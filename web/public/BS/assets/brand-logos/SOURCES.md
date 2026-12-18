# Brand logo sources

These files are used only in the BuySupply storefront mockup. Brand names and marks remain the property of their respective owners. Before production, the BuySupply team should confirm reseller/partner permissions and replace any repository-sourced artwork with an approved manufacturer asset when required.

## Current homepage brand grid

- `abilityone.png` , AbilityOne Program public website: `https://www.abilityone.gov/images/AbilityOne%20Program%20Logo.png`. AbilityOne publishes separate logo-use guidance; production use requires the applicable approval.
- `duracell.svg` , Wikimedia Commons, `File:Duracell logo.svg`.
- `3m.png` , BuySupply media library: `https://media.buysupply.com/storefront/brands/3m-a709e43b5d.png`.
- `dewalt.svg` , Wikimedia Commons, `File:DeWalt Logo.svg`.
- `milwaukee.svg` , vector path from the official Milwaukee Tool website header logo, recolored red for the fixed white tile.
- `511-tactical.svg` , English Wikipedia, `File:Logo-511 Tactical.svg`.
- `carhartt.svg` , Wikimedia Commons, `File:Carhartt (logo).svg`.
- `frigidaire.svg` , Wikimedia Commons, `File:Frigidaire logo 2000.svg`.
- `friedrich.png` , official Friedrich horizontal 3D-gradient wordmark for light backgrounds: `https://www.friedrich.com/hubfs/Friedrich-3d-HORZ-RGB.png?hsLang=en`.
- `streamlight.png` , Wikimedia Commons, `File:Streamlight-Logo-1080x392.png`.
- `maglite.png` , SeekLogo listing for the Maglite wordmark: `https://seeklogo.com/vector-logo/343901/maglite`.
- `pelican.svg` , English Wikipedia, `File:Pelican Products logo.svg`.
- `benchmade.png` , Benchmade public website header logo.
- `gerber.svg` , Gerber Gear public website header logo.
- `massif.svg` , local vector wordmark created for layout use; replace with an approved Massif brand asset before production.
- `high-speed-gear.png` , High Speed Gear public website: `https://www.highspeedgear.com/cdn/shop/files/HSG_Logo_White_Grey_NBG_1.png`.
- `blackhawk.png` , SeekLogo listing for the BLACKHAWK! wordmark: `https://seeklogo.com/vector-logo/363489/blackhawk`.
- `camelbak.svg` , CamelBak public website header logo.
- `bushnell.svg` , Worldvectorlogo, `BUSHNELL`: `https://worldvectorlogo.com/logo/bushnell-1`.
- `sirchie.svg` , Sirchie public website header logo: `https://www.sirchie.com/static/version1793657504/frontend/Sirchie/default/en_US/images/logo.svg`.
- `libman.png` , Libman public website header logo: `https://www.libman.com/sites/default/files/theme-logos/libmanlogoheader%20%282%29.png`.
- `amerex.png` , SeekLogo listing for the Amerex wordmark: `https://seeklogo.com/vector-logo/273723/amerex-extintores`.
- `elkay.svg` , official Elkay header-logo vector supplied from `elkay.com`; the mark is locked to Elkay navy for the fixed white tile.
- `msa-safety.svg` , Worldvectorlogo, `MSA Safety`: `https://worldvectorlogo.com/logo/msa-safety-logo`.
- `gojo.svg` , Worldvectorlogo, `GOJO`: `https://worldvectorlogo.com/logo/gojo`.

## Implementation notes

- All homepage logos are local assets; the page has no runtime dependency on manufacturer or logo-repository hosts.
- `logo-invert` is used only to render supplied light-on-transparent artwork as a dark one-color mark on the mockup's white tiles. It does not alter logo geometry.
- Search links are illustrative query URLs. Production should route each tile through the Nuxt/Vue brand-facet model rather than hard-coded HTML.
