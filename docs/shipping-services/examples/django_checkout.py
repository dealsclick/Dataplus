"""DRF integration recipe. Copy into your checkout app and wire the cart resolver.

1. Copy DataPlusShipping into a private backend integrations module; adjust import.
2. Move ShippingCalculation into checkout/models.py; create/apply its migration.
3. Set DATAPLUS_CART_SHIPPING_RESOLVER to your dotted function. It must enforce
   customer approval/cart ownership and return cart_revision/from plus packages,
   or shipping_items and/or shipping_options for packing comparisons.
4. Route ShippingQuotesView and ShippingSelectionView under the storefront API.
5. Keep the project's existing storefront token authentication on these views.
"""
from datetime import datetime
from django.conf import settings
from django.db import models, transaction
from django.utils import timezone
from django.utils.module_loading import import_string
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema, OpenApiTypes
from .dataplus_shipping import DataPlusShipping, ShippingApiError


class ShippingCalculation(models.Model):
    owner_key = models.CharField(max_length=200)
    cart_key = models.CharField(max_length=200)
    cart_revision = models.CharField(max_length=200)
    quote_id = models.UUIDField(unique=True)
    destination = models.JSONField()
    response = models.JSONField()
    expires_at = models.DateTimeField()
    selected_rate_id = models.UUIDField(null=True)
    amount_minor = models.PositiveBigIntegerField(null=True)

    class Meta:
        app_label = "checkout"  # Replace with the installed checkout app label.
        indexes = [models.Index(fields=["owner_key", "cart_key"])]


class DestinationSerializer(serializers.Serializer):
    line1 = serializers.CharField(max_length=160)
    line2 = serializers.CharField(max_length=160, allow_blank=True, required=False)
    city = serializers.CharField(max_length=160)
    state = serializers.CharField(max_length=2)
    postalCode = serializers.RegexField(r"^\d{5}(?:-\d{4})?$")
    country = serializers.ChoiceField(choices=["US"], default="US")


class ZipDestinationSerializer(serializers.Serializer):
    postalCode = serializers.RegexField(r"^\d{5}(?:-\d{4})?$")
    country = serializers.ChoiceField(choices=["US"], default="US")


class QuoteRequestSerializer(serializers.Serializer):
    cart_id = serializers.CharField(max_length=200)
    destination_mode = serializers.ChoiceField(choices=["zip", "address"], default="address")
    destination = serializers.JSONField(help_text="ZIP mode: postalCode and country. Address mode: line1, city, state, postalCode and country.")

    def validate(self, values):
        validator = ZipDestinationSerializer if values["destination_mode"] == "zip" else DestinationSerializer
        destination = validator(data=values["destination"])
        destination.is_valid(raise_exception=True)
        values["destination"] = destination.validated_data
        return values


class AddressRequestSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=["address", "zip"], default="address")
    line1 = serializers.CharField(max_length=160, allow_blank=True, required=False)
    line2 = serializers.CharField(max_length=160, allow_blank=True, required=False)
    city = serializers.CharField(max_length=160, allow_blank=True, required=False)
    state = serializers.CharField(max_length=2, allow_blank=True, required=False)
    postalCode = serializers.RegexField(r"^\d{5}(?:-\d{4})?$")
    country = serializers.ChoiceField(choices=["US"], default="US")


class SelectionSerializer(serializers.Serializer):
    cart_id = serializers.CharField(max_length=200)
    quote_id = serializers.UUIDField()
    rate_id = serializers.UUIDField()
    destination = DestinationSerializer()


def resolve_cart(request, cart_id, destination):
    """The project resolver uses MongoDB/cart data, never browser measurements.

    It must reject unapproved customers and carts not owned by request.user.
    cart_revision must change with items, quantities, origins or packed cartons.
    Multiple origins require a separate calculation for each shipment group.
    ZIP estimates have no street address: do not infer tax or finalize an order.
    LTL groups must return authoritative freight class/pallets/accessorials;
    never guess their class from parcel weight or accept browser-supplied prices.
    Resolve verified product/packaging profiles before category defaults; retain
    NMFC item/subitem and verification source/date in the product system. Split
    mixed-class handling groups. See /api/shipping-services/docs/freight and
    freight-reference.json for all class meanings and an illustrative profile.
    """
    resolver = import_string(settings.DATAPLUS_CART_SHIPPING_RESOLVER)
    return resolver(request.user, cart_id, destination)


def shipping_error(error):
    code = error.status if error.status in {400, 409, 410, 422, 429} else 503
    return Response({"error": str(error), "request_id": error.request_id,
                     "code": error.code, "fullAddressRequired": error.code == "full_address_required"}, status=code)


class ShippingQuotesView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=QuoteRequestSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = QuoteRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        cart = resolve_cart(request, values["cart_id"], values["destination"])
        try:
            common = {
                "from": cart["from"], "to": values["destination"],
                "reference": values["cart_id"][:80],
                "destinationMode": values["destination_mode"],
            }
            client = DataPlusShipping()
            if "shipping_items" in cart or "shipping_options" in cart:
                # Resolver normalizes datadump UOM/case counts and verified packing
                # facts. Never infer actual weight from dimensional weight.
                quote = client.plan({**common, **{
                    api: cart[field] for field, api in (
                        ("shipping_items", "items"), ("shipping_options", "options"),
                        ("shipping_packing", "packing"), ("freight_accessorials", "freightAccessorials"),
                    ) if field in cart
                }})
            else:
                quote = client.rates({**common, "packages": cart["packages"],
                    **({"freight": cart["freight"], "providers": ["echosync"],
                        "residential": cart["freight"].get("residential", False)}
                       if cart.get("freight") else {}),
                })
        except ShippingApiError as error:
            return shipping_error(error)
        ShippingCalculation.objects.create(
            owner_key=str(request.user.pk), cart_key=values["cart_id"],
            cart_revision=str(cart["cart_revision"]), quote_id=quote["quoteId"],
            destination=values["destination"], response=quote,
            expires_at=datetime.fromisoformat(quote["expiresAt"].replace("Z", "+00:00")),
        )
        # Return only the shipping price/opaque selection identity to Nuxt.
        # DataPlus keeps the calculation breakdown under Recent requests.
        if "shippingPrice" in quote:
            public = quote
        else:
            eligible = [rate for rate in quote["rates"] if rate.get(
                "eligibleForEstimate" if quote.get("estimateOnly") else "eligibleForCheckout")]
            best = min(eligible, key=lambda rate: rate["amountMinor"], default=None)
            public = {"quoteId": quote["quoteId"], "expiresAt": quote["expiresAt"],
                      "rateId": best["id"] if best else None,
                      "shippingPrice": {"amountMinor": best["amountMinor"], "currency": "USD"} if best else None,
                      "estimateOnly": bool(quote.get("estimateOnly"))}
        return Response(public)


class ShippingSelectionView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=SelectionSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = SelectionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        cart = resolve_cart(request, values["cart_id"], values["destination"])
        saved = ShippingCalculation.objects.filter(
            owner_key=str(request.user.pk), cart_key=values["cart_id"],
            quote_id=values["quote_id"],
        ).first()
        if not saved or saved.destination != values["destination"] or (
            saved.cart_revision != str(cart["cart_revision"]) or saved.expires_at <= timezone.now()
        ):
            return Response({"error": "Cart or quote changed. Recalculate shipping."}, status=409)
        try:
            current = DataPlusShipping().quote(str(saved.quote_id))
        except ShippingApiError as error:
            return shipping_error(error)
        if current.get("estimateOnly") or current.get("destinationMode") == "zip":
            return Response({"error": "Enter the full address and recalculate shipping."}, status=409)
        selected = next((rate for rate in current["rates"]
                         if rate["id"] == str(values["rate_id"]) and rate["eligibleForCheckout"]), None)
        if not selected:
            return Response({"error": "Choose a current checkout-eligible rate."}, status=409)
        # Your checkout must lock/check its cart revision atomically at final order
        # confirmation. ShippingSelectionView alone does not freeze the cart.
        with transaction.atomic():
            saved = ShippingCalculation.objects.select_for_update().get(pk=saved.pk)
            saved.selected_rate_id = values["rate_id"]
            saved.amount_minor = selected["amountMinor"]
            saved.save(update_fields=["selected_rate_id", "amount_minor"])
        return Response({"quote_id": str(saved.quote_id), "rate_id": str(saved.selected_rate_id),
                         "amount_minor": saved.amount_minor, "currency": "USD"})

class ShippingAddressView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=AddressRequestSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        serializer = AddressRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = DataPlusShipping().verify_address(serializer.validated_data)
        except ShippingApiError as error:
            return shipping_error(error)
        # Display candidates for explicit shopper selection. Retain their unit,
        # name and phone. ZIP lookup is not street/deliverability verification.
        return Response(result)


# urls.py:
# path("api/v1/checkout/shipping-quotes/", ShippingQuotesView.as_view()),
# path("api/v1/checkout/shipping-selection/", ShippingSelectionView.as_view()),
# path("api/v1/checkout/shipping-address/", ShippingAddressView.as_view()),
# Apply your storefront customer-approval permission and per-user throttles.
# Configure Django's existing storefront CORS allowlist for Nuxt's domain.
# The service credential remains on Django; no DataPlus browser CORS is needed.
