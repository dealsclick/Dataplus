const products = [
  {
    id: "BUS103645TRV",
    name: "Duracell CR123 3V Lithium Battery, 12/Pack",
    price: 38.97,
    category: "batteries",
    categoryName: "Lighting & Electrical / Batteries",
    brand: "Duracell",
    image: "assets/featured-deals/BUS103645TRV.jpg",
    icon: "battery-charging",
    color: "#cf2027",
    availability: "In stock",
    featuredDeal: true,
    dealLabel: "Reliable power",
    summary: "A 12-pack of CR123 3V lithium batteries for business-critical devices and repeat replenishment."
  },
  {
    id: "BUS103642TRV",
    name: "Duracell Procell Intense Power AA Battery, 24/Pack",
    price: 16.54,
    category: "batteries",
    categoryName: "Lighting & Electrical / Batteries",
    brand: "Procell",
    image: "https://media.buysupply.com/TRV/10/103642.jpg",
    icon: "battery-medium",
    color: "#d6a600",
    availability: "Available to order"
  },
  {
    id: "BUS103644TRV",
    name: "Duracell Industrial AAA Battery, 24/Pack",
    price: 17.49,
    category: "batteries",
    categoryName: "Lighting & Electrical / Batteries",
    brand: "Duracell Industrial",
    image: "https://media.buysupply.com/TRV/10/103644.jpg",
    icon: "battery-medium",
    color: "#cf2027",
    availability: "In stock"
  },
  {
    id: "BUS106625TRV",
    name: "Energizer 6V Lithium Battery",
    price: 15.34,
    category: "batteries",
    categoryName: "Lighting & Electrical / Batteries",
    brand: "Energizer",
    image: "https://media.buysupply.com/TRV/10/106625.jpg",
    icon: "battery-charging",
    color: "#e0352b",
    availability: "In stock"
  },
  {
    id: "BUS124874TRV",
    name: "Energizer 3V Lithium Battery, 2/Pack",
    price: 3.51,
    category: "batteries",
    categoryName: "Lighting & Electrical / Batteries",
    brand: "Energizer",
    image: "https://media.buysupply.com/TRV/12/124874.jpg",
    icon: "circle-dot",
    color: "#d82923",
    availability: "In stock"
  },
  {
    id: "BUS124877TRV",
    name: "Energizer AA Rechargeable Battery Charger",
    price: 15.31,
    category: "batteries",
    categoryName: "Lighting & Electrical / Batteries",
    brand: "Energizer",
    image: "https://media.buysupply.com/TRV/12/124877.jpg",
    icon: "battery-charging",
    color: "#2b3338",
    availability: "In stock"
  },
  {
    id: "BUSB2051435GEC",
    name: "Kleen Sweep Sweeping Compound, 50-Lb. Box",
    price: 35.37,
    category: "facility",
    categoryName: "Cleaning, Janitorial, & Maintenance",
    brand: "Kleen Products LLC",
    image: "assets/featured-deals/BUSB2051435GEC.jpg",
    icon: "sparkles",
    color: "#05795e",
    availability: "In stock",
    featuredDeal: true,
    dealLabel: "Facility essential",
    summary: "Industrial sweeping compound for controlling dust and supporting faster floor cleanup."
  },
  {
    id: "BUS708594GEC",
    name: "3M Aura Particulate Respirator 9205+, N95, 440/Case",
    price: 764.57,
    category: "safety",
    categoryName: "Safety & Security",
    brand: "3M",
    image: "assets/featured-deals/BUS708594GEC.jpg",
    icon: "shield-check",
    color: "#1a62aa",
    availability: "Available to order",
    featuredDeal: true,
    dealLabel: "Case-pack value",
    summary: "A bulk case of individually packaged 3M Aura N95 respirators for workplace safety programs."
  },
  {
    id: "4510-01-426-4187",
    name: "Zep Meter Mist 3000 Automatic Dispenser",
    price: 87.97,
    category: "facility",
    brand: "SKILCRAFT",
    image: "https://media.buysupply.com/nib/4510014264187.jpg",
    icon: "spray-can",
    color: "#0bdc80"
  },
  {
    id: "4510-01-521-9866",
    name: "PURELL-SKILCRAFT Wall Dispenser, 1000 mL",
    price: 28.73,
    category: "facility",
    brand: "SKILCRAFT",
    image: "https://media.buysupply.com/nib/4510015219866.jpg",
    icon: "droplets",
    color: "#0bdc80"
  },
  {
    id: "5120-00-900-6097",
    name: "10 lb Double-Faced Sledge Hammer",
    price: 91.50,
    category: "tools",
    brand: "SKILCRAFT",
    image: "https://media.buysupply.com/nib/5120009006097.jpg",
    icon: "hammer",
    color: "#303030"
  },
  {
    id: "5120-01-367-3794",
    name: "Premium Grade #1 Phillips Screwdriver",
    price: 18.86,
    category: "tools",
    brand: "SKILCRAFT",
    image: "https://media.buysupply.com/nib/5120013673794.jpg",
    icon: "screwdriver",
    color: "#303030"
  },
  {
    id: "5340-00-158-3805",
    name: "Commercial Pad Lock",
    price: 18.80,
    category: "safety",
    brand: "BuySupply Catalog",
    image: "https://media.buysupply.com/img/82125/5340001583805.webp",
    icon: "lock-keyhole",
    color: "#147edb"
  },
  {
    id: "5340-01-384-2016",
    name: "Notebook Security Cable, 6 ft.",
    price: 78.23,
    category: "technology",
    brand: "SKILCRAFT",
    image: "https://media.buysupply.com/nib/5340013842016.jpg",
    icon: "cable",
    color: "#088eff"
  }
];

const featuredProductCategories = [
  {
    id: "batteries",
    label: "Batteries",
    icon: "battery-charging",
    eyebrow: "Power & batteries",
    title: "Keep critical devices powered.",
    description: "Shop lithium, alkaline, rechargeable, and professional battery packs for daily operations.",
    image: "assets/featured-banners/batteries-premium.png",
    imageAlt: "Professional batteries and portable power equipment arranged on an industrial workbench",
    href: "https://www.buysupply.com/catalog?category_l1=Lighting+%26+Electrical&category_l2=Batteries",
    cta: "Shop batteries",
    theme: "batteries"
  },
  {
    id: "facility",
    label: "Facility care",
    icon: "spray-can",
    eyebrow: "Facility care",
    title: "Restock the essentials teams use every day.",
    description: "Cleaning systems and dispensers selected for repeat purchasing across busy facilities.",
    image: "assets/featured-banners/facility-care-premium.png",
    imageAlt: "Commercial cleaning and facility care supplies in a modern building",
    href: "search-results.html?q=cleaning",
    cta: "Shop facility care",
    theme: "facility"
  },
  {
    id: "safety",
    label: "Safety",
    icon: "shield-check",
    eyebrow: "Workplace safety",
    title: "Protect every shift.",
    description: "Respiratory protection, security products, and everyday safety essentials for the workplace.",
    image: "assets/featured-banners/safety-premium.png",
    imageAlt: "Hard hat, safety glasses, gloves, respirator, and reflective vest at an industrial site",
    href: "search-results.html?q=safety",
    cta: "Shop safety",
    theme: "safety"
  },
  {
    id: "tools",
    label: "Tools & shop",
    icon: "wrench",
    eyebrow: "Tools & shop",
    title: "Equip the workday.",
    description: "Hand tools and shop essentials selected for teams that keep operations moving.",
    image: "assets/featured-banners/tools-shop-premium.png",
    imageAlt: "Professional cordless drill, sockets, ratchet, and hand tools in an organized workshop",
    href: "search-results.html?q=tools",
    cta: "Shop tools",
    theme: "tools"
  }
];

const navSections = [
  { title: "Fleet & Vehicle Maintenance", children: [
    ["Exterior, Trim & Accessories", "Highway Safety Kits"],
    ["Accessories", "Locking Devices"],
    ["Boating Equipment", "Anchor Winches"],
    ["Tires & Wheels", "Balancing Beads"],
    ["Electrical & Lighting", "Lighting"],
    ["Vehicle Lighting", "Lug Wrenches"],
    ["Interior", "Cargo Mats"],
    ["Marine & Boating", "Radar Enhancers"],
    ["Wheel Covers & Accessories"],
    ["Car Washing Chemicals & Products"]
  ]},
  { title: "Cleaning, Janitorial, & Maintenance", children: [
    ["Facilities Maintenance", "Janitorial Carts & Supply Holders", "Floor Mats", "Pest Control"],
    ["Cleaning Chemicals", "General Purpose Cleaners", "Odor Control", "Disinfectants & Sanitizers", "Glass Cleaners"],
    ["Trash & Recycling", "Trash Receptacles", "Trash Bags", "Indoor Garbage Cans", "Outdoor Garbage Cans"],
    ["Cleaning Equipment", "Cleaning Tools", "Brooms & Dusters", "Mopping", "Buckets & Pails"],
    ["Vacuums and Floor Care Machines", "Floor Machines & Scrubbers", "Vacuum Cleaners", "Sweepers"],
    ["Restroom & Kitchen", "Restroom Equipment & Supplies", "Hand Soap", "Personal Care & Hygiene"]
  ]},
  { title: "Tools & Test Equipment", children: [
    ["Tool Boxes, Storage & Organization", "Protective Cases", "Tool Bags & Organizers"],
    ["Power Tools"],
    ["Drills, Drivers, & Bits", "Power Tool Combo Kits", "Nut Drivers", "Chain & Pole Saws"],
    ["Pressure Gauges", "General Purpose Gauges", "Measuring Tools & Tape Measures"],
    ["Labware & Utensils", "Pipettes & Syringe Tips", "Bottles & Jars"],
    ["Hand Tools", "Knives, Blades, Scrapers & Multi-Tools"]
  ]},
  { title: "Warehouse, Storage, & Material Handling", children: [
    ["Storage", "Cabinets", "Cabinet Accessories", "Bins, Totes & Containers"],
    ["Wire Shelving", "Replacement Pallet Truck Parts", "Forks & Extensions", "Trailer Stabilizers & Jacks"],
    ["Bins, Totes & Containers", "Containers-bulk", "Multi Depth Boxes", "Plastic Pallets"],
    ["Bags & Covers", "Shrink Film Bags", "Bubble Wrap"],
    ["Strapping Supplies", "Edge Protectors", "Boxes-compartment"],
    ["Material Handling", "Carts", "Scaffolding"]
  ]},
  { title: "Food Service & Hospitality", children: [
    ["Food Preparation", "Scoops", "Measuring Cups & Spoons"],
    ["Food, Snacks, Beverages & Vending Machines", "Snacks & Candies", "Coffee & Beverages"],
    ["Breakroom Equipment & Supplies", "Cups, Plates, Bowls & Utensils", "Beverage Systems", "Brewing Equipment Accessories"],
    ["Bath & Body", "Hand Sanitizer", "Personal Hygiene", "Lotion"],
    ["Food Service Bags & Packaging", "Disposable Food Service"],
    ["Bar Equipment & Supplies", "Ice & Wine Buckets"]
  ]},
  { title: "Grounds Maintenance & Landscaping", children: [
    ["Power Equipment", "Concrete Mixing & Preparation"],
    ["Snow Removal", "Snow & Ice Removal & Spreaders"],
    ["Outdoor Furniture & Equipment", "Bikes, Racks, & Storage"],
    ["Outdoor Lawn & Garden Tools & Supplies", "Sprayers", "Planters"],
    ["Outdoor Hardware", "Gardening & Landscaping"],
    ["Landscaping Chemicals", "Herbicides & Weed Control"]
  ]},
  { title: "Appliances", children: [
    ["Commercial Appliances", "Steamers", "Waffle & Crepe Machines", "Rice Cookers"],
    ["Restaurant Equipment Parts", "Electrical Components", "Gas Components"],
    ["Commercial Refrigerators & Freezers", "Bar Coolers"],
    ["Laundry & Fabric Care"],
    ["Can Openers"]
  ]},
  { title: "Technology & Electronics", children: [
    ["AV & Data Networking", "Data Storage Media Management", "Data & Communication Networking", "Cable & Accessories"],
    ["Cell Phones", "Accessories"],
    ["Computer Equipment", "Computer Accessories", "Monitors & Displays", "Scanners", "Tablets"],
    ["Computer Printers & Accessories", "Toner & Cartridges"],
    ["Office Machines", "Computer Printers & Accessories"],
    ["Audio & Sound Systems"]
  ]},
  { title: "Office & School Supplies", children: [
    ["Office Machines", "Clocks & Time Clocks", "Communications & Phones", "Labels & Label Makers"],
    ["Office Supplies", "Folders, Binders, & Indexes", "Paper & Stationery", "Pens, Pencils, & Markers"],
    ["Whiteboards & Bulletin Boards", "Whiteboards", "Desk Accessories"],
    ["Paper Goods", "Paper Towels", "Art & Craft Paper", "Paper", "Forms"],
    ["Labels & Label Makers", "Label Makers & Accessories", "Binding Machines"],
    ["Boards & Easels", "Chalkboards", "Dry-Erase & Whiteboards", "Bulletin Boards"]
  ]},
  { title: "Lighting & Electrical", children: [
    ["Lamps, Bulbs, Ballasts", "Lamps", "LED Bulbs", "Electronic Ballasts"],
    ["Generators & Inverters", "Generator Accessories", "Power Inverters"],
    ["Flashlights", "Flashlights & Accessories"],
    ["Wire & Cable Management", "Cable & Hose Carriers", "Conduit Fishing Tools"],
    ["Light Fixtures & Lamp Holders", "Wall Pack Light Fixtures"],
    ["Wire, Cable & Connectors", "Wire Connectors", "Network & Data Cable"]
  ]},
  { title: "Medical & Lab Equipment", children: [
    ["Medical Devices & Instruments", "Thermometers", "Oximeters & Finger Probes"],
    ["First Aid & Wound Treatment", "First Aid Kits", "Bandages & Dressings"],
    ["Medical & Maintenance Carts", "Medical-supply Carts"],
    ["Exam Room Consumables", "Headlamps"],
    ["Eye Protection", "Eyewear Retainers & Accessories"]
  ]},
  { title: "Furniture", children: [
    ["Tables", "Conference Tables", "Adjustable Standing Tables", "Folding Tables"],
    ["Computer Furniture", "Laptop Charging Carts & Cabinets", "Computer Desks & Workstations"],
    ["Office Furniture", "Desks", "File Cabinets, Credenzas & Bookcases"],
    ["Seating", "Folding Chairs", "Chair Mats", "Chair & Stool Accessories"],
    ["Reception Furniture", "Tables"],
    ["School Furniture", "Science & Laboratory"]
  ]},
  { title: "Packaging & Shipping", children: [
    ["Envelopes & Mailers", "Stayflat Mailers", "Packing List Envelopes & Pouches", "Envelopes"],
    ["Tags", "Inventory Tags", "Safety Record Signs", "Blank Circle Labels"],
    ["Tape", "Packaging Tape & Tape Dispensers"],
    ["Corrugated Boxes & Cartons", "Mailers", "Bins"],
    ["Packaging Supplies & Tools", "Accessories", "Paper Handling Equipment", "Mail Carts"],
    ["Labels & Barcode Supplies", "Thermal Transfer Ribbons", "Labels & Barcode Supplies"]
  ]},
  { title: "Hardware, Building Materials, & Fasteners", children: [["Exterior Hardware", "Signs"], ["Rope, Chain, & Accessories", "Cable, Wire Rope, & Accessories"], ["Springs", "Wave Springs", "Toggle Clamps"], ["Abrasives - Grinding & Cutting", "Discs", "Accessories & Tools"], ["Chains, Connectors, Hooks, Ropes & Straps", "Ropes, Twine & Cables", "Chains"]] },
  { title: "Safety & Security", children: [["Personal Protective Equipment (PPE)", "Hand Protection", "Eye Protection", "Head", "Hearing Protection"], ["Protective Clothing & Workwear", "Jackets", "High Visibility Protective Gear"], ["Lockout Tagout", "Lockout/tagout Devices"], ["Crowd Control", "Wall Mounted Retractable Barriers", "Barricade Tapes"], ["Ladders", "Steel Step Ladders"]] },
  { title: "Hvac & Fans", children: [["Air Conditioning", "Portable ACs"], ["Controls & Thermostats", "General Controls"], ["Lab Equipment & Instruments", "Laboratory Filtration", "Centrifuges"], ["Exhaust Fans", "Whole House Fans", "Dehumidifiers"], ["Fans, Exhaust & Ventilation"]] },
  { title: "Motors & Power Transmission", children: [["Motor Controls", "Push Button Operators & Stations", "Disconnect Switches"]] },
  { title: "Tactical & Public Safety", children: [["Communications & Radios", "2-way Radios, Walkie Talkies, & Accessories"], ["Traffic Safety", "Vests", "Whistles", "Traffic Signs"], ["Bags & Packs", "Backpacks", "Ammo Cases"], ["Shooting & Range Equipment", "Eye Protection", "Targets"], ["Body Armor & Protection", "Body Armor", "Carriers"]] },
  { title: "Pumps & Plumbing", children: [["Water Coolers, Dispensers & Fountains", "Drinking Fountains"], ["Oil & Used Fluid Drains"], ["Plumbing Tools & Equipment", "Plumbing Tools"]] },
  { title: "Leak Diverter", children: [["Leak Diverter-barriers & Sandbags"], ["Bits - Rotary"]] },
  { title: "Metalworking & Cutting Tools", children: [["Saws & Blades", "Saws-circular"], ["Welding", "Welding Accessories & Supplies", "Plasma Cutting"], ["Abrasives - Grinding & Cutting", "Grinding & Cutoff Wheels"], ["Metalworking Machines", "Shop & Arbor Presses", "Drill Presses"], ["Woodworking", "Planers"]] },
  { title: "Outdoor, Camping, & Hunting", children: [["Watches"], ["Sunglasses"], ["Belts"], ["Gloves"], ["Food & Food Storage"], ["Coolers & Drinkware"], ["Prepper"]] },
  { title: "Plumbing Tools & Equipment", children: [["Pipe Threading Equipment"]] },
  { title: "Scissor Lifts & Lift Tables", children: [["Lift Tables-stationary"]] },
  { title: "Service Tools & Parts", children: [["Installation & Maintenance Tools"], ["Gearbox & Speed Reducer Accessories"], ["Chimney Caps"]] },
  { title: "Sinks & Washfountains", children: [["Bar Sinks"]] },
  { title: "Snow & Ice Removal", children: [["Snow Blowers"]] },
  { title: "Snow & Ice Removal, Spreaders", children: [["Snow Removal Sprayers"], ["Sewer Testing"], ["Bird Spikes & Deterrents"]] },
  { title: "Spill Control Supplies", children: [["Containment Berms And Pools"]] },
  { title: "Trash & Recycling", children: [["Sharps & Biohazard Containers"], ["Bulb Recycling Containers"]] },
  { title: "Watering & Irrigation Parts", children: [["Booster Pumps"]] },
  { title: "Welding", children: [["Mig Welding"]] },
  { title: "More Categories", children: [] }
];

const categoryVisuals = {
  "Fleet & Vehicle Maintenance": ["truck", "#088eff"],
  "Cleaning, Janitorial, & Maintenance": ["spray-can", "#0bdc80"],
  "Tools & Test Equipment": ["wrench", "#303030"],
  "Warehouse, Storage, & Material Handling": ["warehouse", "#064a6d"],
  "Food Service & Hospitality": ["utensils", "#f5a400"],
  "Grounds Maintenance & Landscaping": ["shovel", "#07995b"],
  "Appliances": ["refrigerator", "#147edb"],
  "Technology & Electronics": ["monitor", "#088eff"],
  "Office & School Supplies": ["briefcase-business", "#0d64a5"],
  "Lighting & Electrical": ["lightbulb", "#ffd200"],
  "Medical & Lab Equipment": ["microscope", "#0bdc80"],
  "Furniture": ["armchair", "#303030"],
  "Packaging & Shipping": ["package", "#064a6d"],
  "Hardware, Building Materials, & Fasteners": ["hammer", "#565656"],
  "Safety & Security": ["shield-check", "#147edb"],
  "Hvac & Fans": ["fan", "#088eff"],
  "Motors & Power Transmission": ["settings", "#303030"],
  "Tactical & Public Safety": ["radio", "#0d64a5"],
  "Pumps & Plumbing": ["droplets", "#088eff"],
  "Leak Diverter": ["umbrella", "#0bdc80"],
  "Metalworking & Cutting Tools": ["drill", "#565656"],
  "Outdoor, Camping, & Hunting": ["tent", "#07995b"],
  "Plumbing Tools & Equipment": ["wrench", "#064a6d"],
  "Scissor Lifts & Lift Tables": ["move-vertical", "#147edb"],
  "Service Tools & Parts": ["cog", "#303030"],
  "Sinks & Washfountains": ["bath", "#088eff"],
  "Snow & Ice Removal": ["snowflake", "#088eff"],
  "Snow & Ice Removal, Spreaders": ["snowflake", "#147edb"],
  "Spill Control Supplies": ["triangle-alert", "#ffd200"],
  "Trash & Recycling": ["recycle", "#0bdc80"],
  "Watering & Irrigation Parts": ["waves", "#088eff"],
  "Welding": ["flame", "#f5a400"],
  "More Categories": ["more-horizontal", "#66737c"]
};

// Representative products from the live BuySupply catalog. These are intentionally
// clean product cutouts instead of lifestyle/AI artwork so the menu reads like a
// useful catalog index at a glance. The icon remains as a resilient fallback.
const categoryMedia = {
  "Fleet & Vehicle Maintenance": ["assets/menu-categories/fleet-floor-jack.jpg", "Three-and-a-half-ton floor jack"],
  "Cleaning, Janitorial, & Maintenance": ["assets/menu-categories/cleaning-floor-scrubber.jpg", "Commercial floor scrubber"],
  "Tools & Test Equipment": ["assets/menu-categories/tools-mobile-work-center.jpg", "Mobile tool storage center"],
  "Warehouse, Storage, & Material Handling": ["assets/menu-categories/warehouse-wire-shelving.jpg", "Commercial wire shelving"],
  "Food Service & Hospitality": ["assets/menu-categories/food-commercial-freezer.jpg", "Commercial foodservice freezer"],
  "Grounds Maintenance & Landscaping": ["assets/menu-categories/grounds-storage-shed.jpg", "Outdoor storage shed"],
  "Appliances": ["assets/menu-categories/food-commercial-freezer.jpg", "Commercial freezer"],
  "Technology & Electronics": ["assets/menu-categories/technology-security-cable.jpg", "Notebook security cable"],
  "Office & School Supplies": ["assets/menu-categories/office-whiteboard.jpg", "Desktop whiteboard"],
  "Lighting & Electrical": ["assets/menu-categories/lighting-work-light.jpg", "LED work light"],
  "Medical & Lab Equipment": ["assets/menu-categories/medical-laptop-cart.jpg", "Medical laptop cart"],
  "Furniture": ["assets/menu-categories/furniture-office-chair.jpg", "Commercial office chair"],
  "Packaging & Shipping": ["assets/menu-categories/packaging-stretch-wrap.jpg", "Industrial stretch wrap"],
  "Hardware, Building Materials, & Fasteners": ["assets/menu-categories/hardware-machine-screw.jpg", "Industrial machine screw"],
  "Safety & Security": ["assets/menu-categories/safety-hi-vis-vest.jpg", "High-visibility safety vest"],
  "Hvac & Fans": ["assets/menu-categories/hvac-drum-fan.jpg", "High-velocity drum fan"],
  "Motors & Power Transmission": ["assets/menu-categories/motors-gear-motor.jpg", "Industrial gear motor"],
  "Tactical & Public Safety": ["assets/menu-categories/safety-hi-vis-vest.jpg", "High-visibility safety vest"],
  "Pumps & Plumbing": ["assets/menu-categories/plumbing-water-pump.jpg", "Commercial water pump"],
  "Leak Diverter": ["assets/menu-categories/warehouse-carrying-cover.jpg", "Industrial cover"],
  "Metalworking & Cutting Tools": ["assets/menu-categories/metalworking-drill-vise.jpg", "Machining drill press vise"],
  "Outdoor, Camping, & Hunting": ["assets/menu-categories/grounds-storage-shed.jpg", "Outdoor storage shed"],
  "Plumbing Tools & Equipment": ["assets/menu-categories/plumbing-water-pump.jpg", "Commercial water pump"],
  "Scissor Lifts & Lift Tables": ["assets/menu-categories/material-handling-cart.jpg", "Heavy-duty material handling cart"],
  "Service Tools & Parts": ["assets/menu-categories/tools-hand-strip-tool.jpg", "Professional hand tool"],
  "Sinks & Washfountains": ["assets/menu-categories/plumbing-water-pump.jpg", "Commercial plumbing equipment"],
  "Snow & Ice Removal": ["assets/menu-categories/grounds-snow-blower.jpg", "Two-stage snow blower"],
  "Snow & Ice Removal, Spreaders": ["assets/menu-categories/grounds-snow-blower.jpg", "Two-stage snow blower"],
  "Spill Control Supplies": ["assets/menu-categories/warehouse-storage-tote.jpg", "Industrial containment tote"],
  "Trash & Recycling": ["assets/menu-categories/cleaning-trash-receptacle.jpg", "Commercial trash receptacle"],
  "Watering & Irrigation Parts": ["assets/menu-categories/grounds-garden-sprayer.jpg", "Commercial garden sprayer"],
  "Welding": ["assets/menu-categories/metalworking-drill-vise.jpg", "Metalworking equipment"],
};

// Each visible submenu card is tied to a relevant, real product from the
// BuySupply catalog. Keeping this map title-based prevents cards from inheriting
// an unrelated image merely because they share the same grid position.
const submenuMediaByTitle = {
  "Workbenches & Shop Desks": ["assets/menu-categories/workbenches-shop-desks.jpg", "Adjustable-height packing workbench"],
  "Facilities Maintenance": ["assets/menu-categories/cleaning-maintenance-cart.jpg", "Facility maintenance cart"],
  "Cleaning Chemicals": ["assets/menu-categories/cleaning-chemical-applicator.jpg", "Floor solution applicator"],
  "Trash & Recycling": ["assets/menu-categories/cleaning-trash-receptacle.jpg", "Commercial trash receptacle"],
  "Cleaning Equipment": ["assets/menu-categories/cleaning-floor-scrubber.jpg", "Commercial floor scrubber"],
  "Vacuums and Floor Care Machines": ["assets/menu-categories/cleaning-wet-dry-vacuum.jpg", "Commercial wet/dry vacuum"],
  "Restroom & Kitchen": ["assets/menu-categories/cleaning-soap-dispenser.jpg", "Automatic soap dispenser"],
  "Tool Boxes, Storage & Organization": ["assets/menu-categories/tools-mobile-work-center.jpg", "Mobile tool storage center"],
  "Power Tools": ["assets/menu-categories/tools-cordless-drill.jpg", "Cordless drill"],
  "Drills, Drivers, & Bits": ["assets/menu-categories/tools-driver-bit.jpg", "Impact driver bit"],
  "Pressure Gauges": ["assets/menu-categories/tools-pressure-gauge.jpg", "Digital pressure gauge"],
  "Labware & Utensils": ["assets/menu-categories/tools-graduated-cylinder.jpg", "Graduated laboratory cylinder"],
  "Hand Tools": ["assets/menu-categories/tools-hand-strip-tool.jpg", "Professional hand tool"],
  "Storage": ["assets/menu-categories/warehouse-storage-cabinet.jpg", "Commercial storage cabinet"],
  "Wire Shelving": ["assets/menu-categories/warehouse-wire-shelving.jpg", "Commercial wire shelving"],
  "Bins, Totes & Containers": ["assets/menu-categories/warehouse-storage-tote.jpg", "Industrial storage tote"],
  "Bags & Covers": ["assets/menu-categories/warehouse-carrying-cover.jpg", "Equipment carrying cover"],
  "Strapping Supplies": ["assets/menu-categories/warehouse-strapping-dispenser.jpg", "Strapping dispenser"],
  "Material Handling": ["assets/menu-categories/material-handling-cart.jpg", "Heavy-duty material handling cart"],
  "Food Preparation": ["assets/menu-categories/food-commercial-toaster.jpg", "Commercial toaster"],
  "Food, Snacks, Beverages & Vending Machines": ["assets/menu-categories/food-vending-machine.jpg", "Snack and beverage vending machine"],
  "Breakroom Equipment & Supplies": ["assets/menu-categories/food-coffee-maker.jpg", "Commercial coffee maker"],
  "Bath & Body": ["assets/menu-categories/food-hand-sanitizer.jpg", "Commercial hand sanitizer"],
  "Food Service Bags & Packaging": ["assets/menu-categories/food-storage-bags.jpg", "Food storage bags"],
  "Bar Equipment & Supplies": ["assets/menu-categories/food-ice-bucket.jpg", "Hospitality ice bucket"],
  "Power Equipment": ["assets/menu-categories/grounds-pressure-washer.jpg", "Electric pressure washer"],
  "Snow Removal": ["assets/menu-categories/grounds-snow-blower.jpg", "Two-stage snow blower"],
  "Outdoor Furniture & Equipment": ["assets/menu-categories/grounds-concrete-bench.jpg", "Outdoor concrete bench"],
  "Outdoor Lawn & Garden Tools & Supplies": ["assets/menu-categories/grounds-garden-sprayer.jpg", "Commercial garden sprayer"],
  "Outdoor Hardware": ["assets/menu-categories/grounds-outdoor-hardware.jpg", "Outdoor message center hardware"],
  "Landscaping Chemicals": ["assets/menu-categories/grounds-herbicide.jpg", "Landscaping herbicide"],
};

const fleetSubmenuMedia = {
  "Exterior, Trim & Accessories": ["assets/buysupply-live/fleet-cat-2646.jpg", "Highway safety kit"],
  "Accessories": ["assets/buysupply-live/fleet-cat-2843.jpg", "Vehicle locking device"],
  "Boating Equipment": ["assets/buysupply-live/fleet-cat-2863.jpg", "Marine anchor winch"],
  "Tires & Wheels": ["assets/buysupply-live/fleet-cat-2869.jpg", "Tire service supplies"],
  "Electrical & Lighting": ["assets/buysupply-live/fleet-cat-2874.jpg", "Fleet electrical lighting"],
  "Vehicle Lighting": ["assets/buysupply-live/fleet-cat-2876.jpg", "Vehicle lighting component"],
  "Interior": ["assets/buysupply-live/fleet-cat-2880.jpg", "All-weather cargo mat"],
  "Marine & Boating": ["assets/buysupply-live/fleet-cat-2882.jpg", "Marine equipment"],
  "Wheel Covers & Accessories": ["assets/buysupply-live/fleet-cat-3088.jpg", "Wheel accessory"],
  "Car Washing Chemicals & Products": ["assets/buysupply-live/product-armorall.jpg", "Vehicle cleaning product"]
};

const submenuMediaPools = {
  "Cleaning, Janitorial, & Maintenance": [
    ["https://media.buysupply.com/nib/4510014264187.jpg", "Automatic cleaning dispenser"],
    ["assets/buysupply-live/product-santastic.jpg", "Commercial cleaning product"],
    ["assets/buysupply-live/promo-purell.jpg", "PURELL cleaning supplies"],
    ["assets/buysupply-live/product-armorall.jpg", "Maintenance cleaning product"],
    ["https://media.buysupply.com/nib/4510015219866.jpg", "Wall-mounted dispenser"]
  ],
  "Tools & Test Equipment": [
    ["https://media.buysupply.com/nib/5120009006097.jpg", "Sledge hammer"],
    ["https://media.buysupply.com/nib/5120009006098.jpg", "Heavy-duty sledge hammer"],
    ["https://media.buysupply.com/nib/5120009006103.jpg", "Cross-peen hammer"],
    ["https://media.buysupply.com/nib/5120013673794.jpg", "Phillips screwdriver"],
    ["https://media.buysupply.com/nib/5120013673798.jpg", "Professional screwdriver"]
  ],
  "Warehouse, Storage, & Material Handling": [
    ["https://media.buysupply.com/nib/7125016672784.jpg", "Open storage shelving"],
    ["https://media.buysupply.com/nib/7125016672785.jpg", "Black storage shelving"],
    ["https://media.buysupply.com/nib/7125016672787.jpg", "Five-shelf storage unit"]
  ],
  "Food Service & Hospitality": [
    ["https://media.buysupply.com/nib/7210010290370.jpg", "Disposable bath towels"],
    ["https://media.buysupply.com/nib/7290006339124.jpg", "Ironing board pad"],
    ["https://media.buysupply.com/nib/7330003794439.jpg", "Bakery pad"],
    ["https://media.buysupply.com/nib/7340000221315.jpg", "Heavy-duty forks"],
    ["https://media.buysupply.com/nib/7340000221316.jpg", "Heavy-duty knives"]
  ],
  "Grounds Maintenance & Landscaping": [
    ["https://media.buysupply.com/TRV/10/100080.jpg", "Outdoor storage shed"],
    ["https://media.buysupply.com/TRV/10/100157.jpg", "Power cleaner"],
    ["https://media.buysupply.com/TRV/10/100356.jpg", "Outdoor pest treatment"],
    ["https://media.buysupply.com/TRV/10/100357.jpg", "Grounds pest treatment"],
    ["https://media.buysupply.com/TRV/10/100358.jpg", "Outdoor spray"]
  ],
  "Technology & Electronics": [
    ["https://media.buysupply.com/nib/5340013842016.jpg", "Notebook security cable"],
    ["https://media.buysupply.com/nib/5340015987496.jpg", "Computer combination lock"],
    ["https://media.buysupply.com/nib/5340016952543.jpg", "Keyed laptop lock"],
    ["https://media.buysupply.com/nib/5340016952544.jpg", "Computer security lock"],
    ["https://media.buysupply.com/nib/5340016952546.jpg", "Laptop and tablet lock"]
  ],
  "Office & School Supplies": [
    ["https://media.buysupply.com/nib/6645013425313.jpg", "Commercial wall clock"],
    ["https://media.buysupply.com/nib/6645013425314.jpg", "Large wall clock"],
    ["https://media.buysupply.com/nib/6645013428199.jpg", "Twelve-hour wall clock"],
    ["https://media.buysupply.com/nib/6645013897951.jpg", "White wall clock"],
    ["https://media.buysupply.com/nib/6645014678478.jpg", "Slimline wall clock"]
  ],
  "Lighting & Electrical": [
    ["https://media.buysupply.com/LCI/59/5970004194291.jpg", "Electrical insulation tape"],
    ["https://media.buysupply.com/nib/5970010139367.jpg", "White electrical tape"],
    ["https://media.buysupply.com/nib/6135008264798.jpg", "AAA batteries"],
    ["https://media.buysupply.com/nib/6135008357210.jpg", "D batteries"],
    ["https://media.buysupply.com/nib/6135009002139.jpg", "Nine-volt batteries"]
  ],
  "Medical & Lab Equipment": [
    ["https://media.buysupply.com/nib/5140007724142.jpg", "Medical equipment bag"],
    ["https://media.buysupply.com/nib/6545006561094.jpg", "Industrial first aid kit"],
    ["https://media.buysupply.com/nib/6545006639032.jpg", "Office first aid kit"],
    ["https://media.buysupply.com/nib/6545006645313.jpg", "Vehicle first aid kit"],
    ["https://media.buysupply.com/nib/6545014651800.jpg", "Portable first aid kit"]
  ],
  "Furniture": [
    ["https://media.buysupply.com/GEC/b9/b926841.jpg", "Commercial task chair"],
    ["https://media.buysupply.com/GEC/b9/b926946.jpg", "Adjustable commercial chair"],
    ["https://media.buysupply.com/GEC/b9/b926842.jpg", "Black commercial chair"],
    ["https://media.buysupply.com/nib/7105015766177.jpg", "Four-foot folding table"],
    ["https://media.buysupply.com/nib/7105015766178.jpg", "Six-foot folding table"]
  ],
  "Packaging & Shipping": [
    ["https://media.buysupply.com/nib/5640001032254.jpg", "Heavy-duty duct tape"],
    ["https://media.buysupply.com/nib/5640015775962.jpg", "Yellow industrial tape"],
    ["https://media.buysupply.com/nib/5640015775963.jpg", "Blue industrial tape"],
    ["https://media.buysupply.com/nib/7045014445160.jpg", "Recordable media for shipping"]
  ]
};

function submenuProductMedia(sectionTitle, groupTitle, groupIndex = 0) {
  if (sectionTitle === "Fleet & Vehicle Maintenance" && fleetSubmenuMedia[groupTitle]) {
    return fleetSubmenuMedia[groupTitle];
  }

  if (submenuMediaByTitle[groupTitle]) return submenuMediaByTitle[groupTitle];

  const label = groupTitle.toLowerCase();
  const keywordMedia = [
    [/chair|desk|furniture|seating/, categoryMedia.Furniture],
    [/first aid|medical|health|laboratory|lab equipment/, categoryMedia["Medical & Lab Equipment"]],
    [/shelv|storage|rack|cabinet|material handling|lift table/, categoryMedia["Warehouse, Storage, & Material Handling"]],
    [/motor|power transmission|gearbox/, categoryMedia["Motors & Power Transmission"]],
    [/sink|water|plumb|pump|fountain|irrigation/, categoryMedia["Pumps & Plumbing"]],
    [/package|shipping|tape|label|mailer|carton|envelope/, categoryMedia["Packaging & Shipping"]],
    [/security|lock|crowd control|barrier|body armor/, categoryMedia["Safety & Security"]],
    [/electrical|lighting|light|lamp|bulb|ballast/, categoryMedia["Lighting & Electrical"]],
    [/weld|abrasive|grind|cutting|metalwork|saw|blade/, categoryMedia["Metalworking & Cutting Tools"]],
    [/tool|hammer|wrench|installation|maintenance/, categoryMedia["Tools & Test Equipment"]],
    [/food|kitchen|restaurant|hospitality|utensil|breakroom/, categoryMedia["Food Service & Hospitality"]],
    [/outdoor|grounds|landscap|camp|snow|ice/, categoryMedia["Grounds Maintenance & Landscaping"]],
    [/clean|janitorial|trash|recycl|spill/, categoryMedia["Cleaning, Janitorial, & Maintenance"]],
    [/computer|technology|network|phone|audio|printer|electronics/, categoryMedia["Technology & Electronics"]],
    [/office|school|paper|writing|calendar/, categoryMedia["Office & School Supplies"]]
  ];

  return keywordMedia.find(([pattern]) => pattern.test(label))?.[1] || categoryMedia[sectionTitle];
}

// Lucide is the resilient fallback when a subcategory has no representative
// product image. Department-level navigation always uses Lucide icons.
const submenuVisuals = {
  "Facilities Maintenance": ["clipboard-check", "#0876c9"],
  "Cleaning Chemicals": ["flask-conical", "#05a66a"],
  "Trash & Recycling": ["recycle", "#07995b"],
  "Cleaning Equipment": ["spray-can", "#0876c9"],
  "Vacuums and Floor Care Machines": ["wind", "#0d64a5"],
  "Restroom & Kitchen": ["bath", "#05a66a"],
  "Tool Boxes, Storage & Organization": ["briefcase", "#303030"],
  "Power Tools": ["drill", "#e88416"],
  "Drills, Drivers, & Bits": ["drill", "#0876c9"],
  "Pressure Gauges": ["gauge", "#0d64a5"],
  "Labware & Utensils": ["flask-conical", "#05a66a"],
  "Hand Tools": ["wrench", "#303030"],
  "Storage": ["archive", "#064a6d"],
  "Wire Shelving": ["rows-3", "#0876c9"],
  "Bins, Totes & Containers": ["boxes", "#0d64a5"],
  "Bags & Covers": ["luggage", "#565656"],
  "Strapping Supplies": ["package-check", "#05a66a"],
  "Material Handling": ["truck", "#e88416"],
  "Food Preparation": ["cooking-pot", "#e88416"],
  "Food, Snacks, Beverages & Vending Machines": ["candy", "#c85a18"],
  "Breakroom Equipment & Supplies": ["coffee", "#8a5b3d"],
  "Bath & Body": ["droplets", "#0876c9"],
  "Food Service Bags & Packaging": ["package", "#0d64a5"],
  "Bar Equipment & Supplies": ["wine", "#9b4d77"],
  "Power Equipment": ["drill", "#e88416"],
  "Snow Removal": ["snowflake", "#0876c9"],
  "Outdoor Furniture & Equipment": ["armchair", "#07995b"],
  "Outdoor Lawn & Garden Tools & Supplies": ["shovel", "#07995b"],
  "Outdoor Hardware": ["fence", "#565656"],
  "Landscaping Chemicals": ["spray-can", "#05a66a"],
};

function submenuVisual(sectionTitle, groupTitle) {
  if (submenuVisuals[groupTitle]) return submenuVisuals[groupTitle];

  const label = groupTitle.toLowerCase();
  const keywordIcons = [
    [/chair|desk|furniture|seating|table/, ["armchair", "#303030"]],
    [/first aid|medical|health|laboratory|exam|eye protection/, ["cross", "#05a66a"]],
    [/shelv|storage|rack|cabinet|material handling|lift table/, ["warehouse", "#064a6d"]],
    [/motor|power transmission|gearbox/, ["settings", "#303030"]],
    [/sink|water|plumb|pump|fountain|irrigation/, ["droplets", "#0876c9"]],
    [/package|shipping|tape|label|mailer|carton|envelope/, ["package", "#0d64a5"]],
    [/security|lock|crowd control|barrier|body armor/, ["shield-check", "#147edb"]],
    [/electrical|lighting|light|lamp|bulb|ballast/, ["lightbulb", "#d79b22"]],
    [/weld|abrasive|grind|cutting|metalwork|saw|blade/, ["flame", "#e88416"]],
    [/tool|hammer|wrench|installation|maintenance/, ["wrench", "#303030"]],
    [/food|kitchen|restaurant|hospitality|utensil|breakroom/, ["utensils", "#e88416"]],
    [/outdoor|grounds|landscap|camp|snow|ice/, ["shovel", "#07995b"]],
    [/clean|janitorial|trash|recycl|spill/, ["spray-can", "#05a66a"]],
    [/computer|technology|network|phone|audio|printer|electronics/, ["monitor", "#0876c9"]],
    [/office|school|paper|writing|calendar/, ["briefcase-business", "#0d64a5"]],
  ];

  return keywordIcons.find(([pattern]) => pattern.test(label))?.[1]
    || categoryVisuals[sectionTitle]
    || ["boxes", "#0876c9"];
}

function submenuProductVisual(sectionTitle, groupTitle, groupIndex) {
  const media = submenuProductMedia(sectionTitle, groupTitle, groupIndex);
  if (media) {
    return `
      <span class="mega-group-photo">
        <img src="${media[0]}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.hidden=true">
      </span>
    `;
  }

  const [icon, color] = submenuVisual(sectionTitle, groupTitle);
  return `<span class="mega-group-icon" style="--visual: ${color}" aria-hidden="true"><i data-lucide="${icon}"></i></span>`;
}

function categoryMenuVisual(title, className) {
  const [icon, color] = categoryVisuals[title] || ["boxes", "#088eff"];
  const media = categoryMedia[title];
  const photo = media
    ? `<img src="${media[0]}" alt="" loading="lazy" decoding="async" onerror="this.hidden=true; this.nextElementSibling.style.display='block'">`
    : "";

  return `
    <span class="${className}${media ? " has-product-photo" : ""}" style="--visual: ${color}" aria-hidden="true"${media ? ` title="Representative product: ${media[1]}"` : ""}>
      ${photo}
      <i data-lucide="${icon}"></i>
    </span>
  `;
}

// The permanent horizontal navigation uses Lucide names that translate
// directly to Nuxt UI's `i-lucide-*` convention. Product photography remains
// inside the expanded All Categories menu and its larger subcategory cards.
const primaryNavigationVisuals = {
  "Fleet & Vehicle": ["truck", "#0876c9"],
  "Cleaning & Janitorial": ["spray-can", "#05a66a"],
  "Tools": ["wrench", "#303030"],
  "Warehouse": ["warehouse", "#064a6d"],
  "Technology": ["monitor", "#0876c9"],
  "Office & School": ["briefcase-business", "#0d64a5"],
  "Furniture": ["armchair", "#8a5b3d"],
  "Packaging": ["package", "#07995b"],
};

const sharedPrimaryNavigation = [
  ["Fleet & Vehicle", "fleet-vehicle-maintenance.html"],
  ["Cleaning & Janitorial", "search-results.html?q=cleaning"],
  ["Tools", "search-results.html?q=tools"],
  ["Warehouse", "search-results.html?q=warehouse"],
  ["Technology", "search-results.html?q=technology"],
  ["Office & School", "search-results.html?q=office"],
  ["Furniture", "search-results.html?q=furniture"],
  ["Packaging", "search-results.html?q=packaging"],
];

function normalizeSharedHeader() {
  const stripInner = document.querySelector(".top-strip .strip-inner");
  if (stripInner) {
    stripInner.innerHTML = `
      <span>Welcome to BuySupply.com</span>
      <span>Net terms available for approved accounts</span>
      <nav class="utility-links" aria-label="Quick links">
        <a href="quick-order.html">Bulk Order</a>
        <a href="help-me-source.html">Help Me Source</a>
        <a href="account-orders.html">Track Order</a>
        <a href="tel:+16462132345">646.213.2345</a>
        <a href="checkout.html?mode=register" data-register-link>Create an Account</a>
        <a href="checkout.html?mode=signin" data-sign-in-link>Sign In</a>
      </nav>
    `;
  }

  const header = document.querySelector(".site-header");
  if (!header) return;

  const brand = header.querySelector(".brand");
  if (brand) {
    brand.href = "buysupply-mockup.html";
    brand.setAttribute("aria-label", "BuySupply home");
    brand.querySelector("img")?.setAttribute("alt", "BuySupply.com");
    if (!brand.querySelector(".brand-tagline")) {
      brand.insertAdjacentHTML("beforeend", `<span class="brand-tagline">Everything you need, Hassle free.</span>`);
    }
  }

  const search = header.querySelector(".search");
  search?.setAttribute("role", "search");
  const searchInput = search?.querySelector('input[type="search"]');
  searchInput?.setAttribute("placeholder", "Search by keyword, item number, brand, or category");

  const quickActions = header.querySelector(".quick-actions");
  quickActions?.setAttribute("aria-label", "Account tools");
  const supportAction = quickActions?.querySelector('[data-lucide="headphones"]')?.closest("button, a");
  if (supportAction && supportAction.tagName !== "A") {
    supportAction.outerHTML = `<a class="icon-button" href="contact-us.html" aria-label="Customer support"><i data-lucide="headphones"></i></a>`;
  } else if (supportAction) {
    supportAction.href = "contact-us.html";
    supportAction.setAttribute("aria-label", "Customer support");
  }
  const accountAction = quickActions?.querySelector('[data-lucide="user-round"]')?.closest("button, a");
  if (accountAction && accountAction.tagName !== "A") {
    accountAction.outerHTML = `<a class="icon-button" href="account-dashboard.html" aria-label="Business account"><i data-lucide="user-round"></i></a>`;
  } else if (accountAction) {
    accountAction.href = "account-dashboard.html";
    accountAction.setAttribute("aria-label", "Business account");
  }
  quickActions?.querySelector('[data-lucide="shopping-cart"]')?.closest("button, a")?.setAttribute("aria-label", "Cart");

  const navInner = header.querySelector(".nav-inner");
  if (navInner) {
    Array.from(navInner.children).forEach((item) => {
      if (item.tagName === "A") item.remove();
    });
    sharedPrimaryNavigation.forEach(([label, href]) => {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = label;
      navInner.appendChild(link);
    });
  }

  const megaMenu = header.querySelector(".mega-menu");
  megaMenu?.setAttribute("aria-label", "Category menu preview");
  megaMenu?.querySelector(".mega-category-list")?.setAttribute("aria-label", "All departments");
  megaMenu?.querySelector(".mega-category-panel")?.setAttribute("aria-label", "Department categories");
}

function decoratePrimaryNavigation() {
  document.querySelectorAll(".nav-inner > a").forEach((link) => {
    const label = link.textContent.trim();
    if (["Bulk Order", "Help Me Source", "About Us"].includes(label)) {
      link.remove();
      return;
    }
    const visual = primaryNavigationVisuals[label];
    if (!visual || link.querySelector(".nav-link-icon")) return;

    const [icon, color] = visual;
    link.classList.add("nav-category-link");
    link.style.setProperty("--nav-icon", color);
    link.insertAdjacentHTML("afterbegin", `<span class="nav-link-icon" aria-hidden="true"><i data-lucide="${icon}"></i></span>`);
  });
}

const fleetCategories = [
  { title: "Exterior, Trim & Accessories", count: 45, icon: "car-front", color: "#088eff", child: "Highway Safety Kits", image: "assets/buysupply-live/fleet-cat-2646.jpg" },
  { title: "Accessories", count: 9, icon: "lock-keyhole", color: "#303030", child: "Locking Devices", image: "assets/buysupply-live/fleet-cat-2843.jpg" },
  { title: "Boating Equipment", count: 45, icon: "anchor", color: "#0d64a5", child: "Anchor Winches", image: "assets/buysupply-live/fleet-cat-2863.jpg" },
  { title: "Tires & Wheels", count: 45, icon: "circle-dot", color: "#565656", child: "Balancing Beads", image: "assets/buysupply-live/fleet-cat-2869.jpg" },
  { title: "Electrical & Lighting", count: 45, icon: "lightbulb", color: "#f5c044", child: "Lighting", image: "assets/buysupply-live/fleet-cat-2874.jpg" },
  { title: "Vehicle Lighting", count: 45, icon: "flashlight", color: "#147edb", child: "Lug Wrenches", image: "assets/buysupply-live/fleet-cat-2876.jpg" },
  { title: "Interior", count: 45, icon: "car", color: "#064a6d", child: "Cargo Mats", image: "assets/buysupply-live/fleet-cat-2880.jpg" },
  { title: "Marine & Boating", count: 45, icon: "ship", color: "#088eff", child: "Radar Enhancers", image: "assets/buysupply-live/fleet-cat-2882.jpg" },
  { title: "Wheel Covers & Accessories", count: 12, icon: "disc", color: "#66737c", child: "Wheel protection", image: "assets/buysupply-live/fleet-cat-3088.jpg" },
  { title: "Car Washing Chemicals & Products", count: 8, icon: "spray-can", color: "#0bdc80", child: "Vehicle care" }
];

const fleetProducts = [
  { id: "BS-FLT-101", name: "Highway Safety Kit, Compact Fleet Pack", price: 64.95, brand: "Buy Supply Preferred", icon: "traffic-cone", color: "#088eff", tag: "Exterior safety", image: "assets/buysupply-live/fleet-cat-2646.jpg" },
  { id: "BS-FLT-118", name: "Locking Device Set for Vehicle Storage", price: 42.5, brand: "Peerless Industrial Group", icon: "lock-keyhole", color: "#303030", tag: "Accessories", image: "assets/buysupply-live/fleet-cat-2843.jpg" },
  { id: "BS-FLT-204", name: "Marine Anchor Winch Assembly", price: 189.0, brand: "BOOMERANG RUBBER INC", icon: "anchor", color: "#0d64a5", tag: "Boating equipment", image: "assets/buysupply-live/fleet-cat-2863.jpg" },
  { id: "BS-FLT-229", name: "Balancing Beads, Truck Tire Service Pack", price: 38.25, brand: "Buy Supply Preferred", icon: "circle-dot", color: "#565656", tag: "Tires & wheels", image: "assets/buysupply-live/fleet-cat-2869.jpg" },
  { id: "BS-FLT-317", name: "LED Vehicle Lighting Maintenance Kit", price: 76.8, brand: "Bryant Electric Div Of Hubbell", icon: "flashlight", color: "#147edb", tag: "Vehicle lighting", image: "assets/buysupply-live/fleet-cat-2876.jpg" },
  { id: "BS-FLT-318", name: "LED Fleet Lighting Service Kit, Generation 2", price: 82.4, brand: "Buy Supply Preferred", icon: "flashlight", color: "#0876c9", tag: "Vehicle lighting", image: "assets/buysupply-live/fleet-cat-2874.jpg", summary: "Updated fleet lighting kit with current connectors, improved storage, and expanded 12V vehicle compatibility." },
  { id: "BS-FLT-344", name: "Heavy Duty Lug Wrench, Cross Style", price: 28.4, brand: "Buy Supply Preferred", icon: "wrench", color: "#064a6d", tag: "Roadside tools" },
  { id: "BS-FLT-422", name: "All-Weather Cargo Mat Set, Black", price: 94.99, brand: "Lorell", icon: "car", color: "#303030", tag: "Interior", image: "assets/buysupply-live/fleet-cat-2880.jpg" },
  { id: "BUS885464TRV", name: "GAL ZepCitrus Degreaser", price: 14.41, brand: "ZEP INC", icon: "spray-can", color: "#0bdc80", tag: "Industrial cleaner", image: "https://media.buysupply.com/TRV/88/885464.jpg" }
];

const productDetails = [
  {
    id: "BS-FLT-317",
    name: "LED Vehicle Lighting Maintenance Kit",
    brand: "Bryant Electric Div Of Hubbell",
    price: 76.8,
    category: "Fleet & Vehicle Maintenance",
    subcategory: "Vehicle Lighting",
    icon: "flashlight",
    color: "#147edb",
    image: "assets/buysupply-live/fleet-cat-2876.jpg",
    model: "Fleet Kit 12V-LED",
    mfrModel: "BS-LIGHT-KIT",
    sourceName: "BuySupply vehicle lighting catalog",
    sourceUrl: "https://www.buysupply.com/catalog?q=vehicle+lighting+kit",
    status: "discontinued",
    replacedBy: "BS-FLT-318",
    replacementRelationship: "direct_replacement",
    suggestedReplacements: ["BS-FLT-318", "BS-FLT-101", "BS-FLT-344", "BUSB3224574GEC", "BUSB248154GEC"],
    similar: ["BS-FLT-101", "BS-FLT-344", "BUSB3224574GEC", "BUSB248154GEC"],
    summary: "A business-ready maintenance kit for keeping fleet warning lights, portable work lights, and roadside lighting supplies organized for service teams.",
    bullets: ["Contract eligible", "Ships in 1-2 business days", "Recommended for vehicle service teams", "Bulk quote available at 12+ units"],
    specs: [
      ["Lamp Type", "LED service and warning light assortment"],
      ["Voltage", "12V DC vehicle applications"],
      ["Use Case", "Fleet maintenance, roadside safety, shop service"],
      ["Package Includes", "Replacement lighting, adapters, and storage case"],
      ["Compliance", "RoHS-style product documentation placeholder"]
    ],
    documents: [
      { label: "Browse Vehicle Lighting", url: "https://www.buysupply.com/catalog?q=vehicle+lighting+kit" },
      { label: "Ask BuySupply to Source a Match", url: "https://www.buysupply.com/contact" }
    ],
    related: ["BS-FLT-101", "BS-FLT-344", "BUSB3224574GEC"]
  },
  {
    id: "BUS885464TRV",
    name: "GAL ZepCitrus Degreaser",
    brand: "ZEP INC",
    price: 14.41,
    category: "Cleaning, Janitorial, & Maintenance",
    subcategory: "Industrial Chemicals & Cleaners",
    icon: "spray-can",
    color: "#0bdc80",
    image: "https://media.buysupply.com/TRV/88/885464.jpg",
    model: "Zep Citrus Degreaser, 1 Gallon",
    mfrModel: "ZUCIT128",
    sourceName: "BuySupply product",
    sourceUrl: "https://www.buysupply.com/product/BUS885464TRV",
    summary: "Heavy-duty citrus degreaser that dissolves grease, oil, and soil and can be used full strength or diluted to make up to 20 gallons.",
    bullets: ["128 available", "Ships from stock", "Sold per each, minimum 4", "Business reorder eligible"],
    specs: [
      ["Cleaner Form", "Liquid concentrate"],
      ["Container Size", "1 gallon"],
      ["Manufacturer Part Number", "ZUCIT128"],
      ["Use", "Industrial cleaner and degreaser"],
      ["Dilution", "Use full strength or dilute to make up to 20 gallons"]
    ],
    documents: [
      { label: "View on BuySupply", url: "https://www.buysupply.com/product/BUS885464TRV" },
      { label: "Browse ZEP Degreasers", url: "https://www.buysupply.com/catalog?q=ZEP+degreaser" }
    ],
    related: ["BS-FLT-422", "BS-2208", "BS-FLT-317"]
  },
  {
    id: "BUSB3224574GEC",
    name: "20V MAX XR 2-Tool Combo Kit, 4Ah XR Powerpack Batteries, Hammer Drill/Impact Driver",
    brand: "Stanley Black & Decker",
    price: 657.07,
    category: "Tools & Test Equipment",
    subcategory: "Power Tools",
    icon: "drill",
    color: "#f5c044",
    image: "https://media.buysupply.com/GEC/b32/b3224574.jpg",
    model: "DCK2101QQ2",
    mfrModel: "DCK2101QQ2",
    sourceName: "BuySupply product",
    sourceUrl: "https://www.buysupply.com/product/BUSB3224574GEC",
    summary: "Business-ready DEWALT 20V MAX XR hammer drill and impact driver kit with two 4Ah Powerpack batteries, charger, and contractor bag.",
    bullets: ["1,000 available", "Ships from stock", "Includes two 4Ah batteries and charger", "Eligible for tool crib replenishment programs"],
    specs: [
      ["Battery Platform", "20V MAX lithium-ion"],
      ["Tool Count", "2-tool combo kit"],
      ["Included", "Hammer drill, impact driver, batteries, charger, bag"],
      ["Use Case", "Facility maintenance and fleet shop repair"],
      ["Procurement Note", "Ideal for approved tool crib lists"]
    ],
    documents: [
      { label: "View on BuySupply", url: "https://www.buysupply.com/product/BUSB3224574GEC" }
    ],
    related: ["BS-FLT-344", "BUSB248154GEC", "BS-FLT-317"]
  },
  {
    id: "BUSB248154GEC",
    name: "201 Piece 1/4\", 3/8\", & 1/2\" Drive Mechanics Tool Set",
    brand: "Stanley Tools",
    price: 239.26,
    category: "Tools & Test Equipment",
    subcategory: "Hand Tool Sets",
    icon: "wrench",
    color: "#303030",
    image: "https://media.buysupply.com/GEC/b2/b248154.jpg",
    model: "STMT71654",
    mfrModel: "STMT71654",
    sourceName: "BuySupply product",
    sourceUrl: "https://www.buysupply.com/product/BUSB248154GEC",
    summary: "Stanley 201-piece mechanics tool set with 1/4-inch, 3/8-inch, and 1/2-inch drive tools in a durable carry case.",
    bullets: ["201-piece set", "Chrome vanadium forged body", "Full polish chrome finish", "Ships from stock"],
    specs: [
      ["Piece Count", "201"],
      ["Tool Type", "Sockets, ratchets, bits, hex keys, wrenches"],
      ["Finish", "Polished chrome"],
      ["Storage", "Molded case"],
      ["Manufacturer Part Number", "STMT71654"]
    ],
    documents: [
      { label: "View on BuySupply", url: "https://www.buysupply.com/product/BUSB248154GEC" }
    ],
    related: ["BUSB3224574GEC", "BS-FLT-344", "BS-FLT-101"]
  }
];

const unifiedProducts = [
  ...products.map((item) => ({
    ...item,
    brand: item.brand || "Buy Supply Preferred",
    categoryName: item.categoryName || (item.category === "office" ? "Office & School Supplies" : item.category === "facility" ? "Cleaning, Janitorial, & Maintenance" : item.category === "technology" ? "Technology & Electronics" : "Breakroom & Warehouse"),
    summary: item.summary || "Business catalog item with contract pricing eligibility, reorder support, and account checkout controls."
  })),
  ...fleetProducts.map((item) => ({
    ...item,
    categoryName: "Fleet & Vehicle Maintenance",
    summary: "Fleet maintenance item with bulk quote support, account pricing eligibility, and reorder list support."
  })),
  ...productDetails
];

const cart = loadCart();
const ORDER_MINIMUM = 100;
let activeFilter = "all";
let activeFeaturedCategory = "batteries";
let currentStep = 1;
let sourceRequestFiles = [];
let sourceRequestQuoteFiles = new Set();
let sourceRequestStep = 1;

const productGrid = document.querySelector("#productGrid");
const featuredCategoryTabs = document.querySelector("[data-featured-category-tabs]");
const featuredBanner = document.querySelector("[data-featured-banner]");
const featuredDealGrid = document.querySelector("[data-featured-deal-grid]");
const productDetailRoot = document.querySelector("[data-product-detail]");
const searchResultsRoot = document.querySelector("[data-search-results]");
const quickOrderRoot = document.querySelector("[data-quick-order]");
const sourceRequestRoot = document.querySelector("[data-source-request]");
const dashboardRoot = document.querySelector("[data-account-dashboard]");
const approvalDetailRoot = document.querySelector("[data-approval-detail]");
const orderDetailRoot = document.querySelector("[data-order-detail]");
const quoteDetailRoot = document.querySelector("[data-quote-detail]");
const cartPageRoot = document.querySelector("[data-cart-page]");
const checkoutPageRoot = document.querySelector("[data-checkout-page]");
const confirmationPageRoot = document.querySelector("[data-confirmation-page]");
const invoiceDetailRoot = document.querySelector("[data-invoice-detail]");
const returnDetailRoot = document.querySelector("[data-return-detail]");
const payInvoiceRoot = document.querySelector("[data-pay-invoice]");
const cartPanel = document.querySelector(".cart-panel");
const cartItems = document.querySelector(".cart-items");
const cartEmpty = document.querySelector(".cart-empty");
const cartCount = document.querySelector(".cart-count");
const cartTotal = document.querySelector(".cart-total");
const scrim = document.querySelector(".scrim");
const modalBackdrop = document.querySelector(".modal-backdrop");
const authModal = document.querySelector(".auth-modal");
const authStart = document.querySelector("[data-auth-start]");
const registerFlow = document.querySelector("[data-register-flow]");
const navRow = document.querySelector(".nav-row");
const menuToggle = document.querySelector("[data-toggle-menu]");
const megaCategoryList = document.querySelector(".mega-category-list");
const megaCategoryPanel = document.querySelector(".mega-category-panel");
const fleetCategorySection = document.querySelector("#fleet-category");
const fleetCategoryGrid = document.querySelector(".fleet-category-grid");
const fleetProductGrid = document.querySelector(".fleet-products");
const heroMedia = document.querySelector(".hero-media");
const heroVideo = document.querySelector(".hero-video");
const heroVideoPlayer = document.querySelector("#heroVideoPlayer");
const browseGateConfig = {
  storageKey: "buysupply-v3-browse-gate-unlocked",
  bannerDismissedKey: "buysupply-v3-account-access-collapsed",
  demoTimerMs: 2500,
  interactionLimit: 4,
  scrollDepth: 900,
  scrollPercent: 0.55,
  catalogPages: ["fleet-category", "product-detail", "search-results"]
};

let youtubePlayer;
let isHeroVideoPlaying = false;
let isHeroVideoScrolledAway = false;
let userDockedHeroVideo = false;
let guestBrowseInteractions = 0;
let browseGateShown = false;

function money(value) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function productUrl(id) {
  return `product-detail.html?sku=${encodeURIComponent(id)}`;
}

function findProduct(id) {
  return [...unifiedProducts].reverse().find((item) => item.id === id);
}

window.BuySupplyV3Catalog = {
  products: unifiedProducts,
  findProduct,
  formatMoney: money,
  cartStorageKey: "buysupply-v3-cart"
};

const businessAccount = {
  name: "Palomeque Supply Group",
  contact: "Luis Palomeque",
  email: "lpalomeque@outlook.com",
  phone: "646.213.2345",
  billing: "1200 Commerce Way, Miami, FL 33101",
  shipping: "Main warehouse dock, 1200 Commerce Way, Miami, FL 33101",
  terms: "Net 30 terms",
  poRequired: true
};

const invoiceData = [
  { id: "INV-10431", order: "BS-10431", date: "June 07, 2026", due: "July 07, 2026", status: "Open", amount: 428.15, balance: 428.15 },
  { id: "INV-10388", order: "BS-10388", date: "May 24, 2026", due: "June 23, 2026", status: "Paid", amount: 2109.44, balance: 0 },
  { id: "INV-10276", order: "BS-10276", date: "April 30, 2026", due: "May 30, 2026", status: "Paid", amount: 782.60, balance: 0 }
];

const returnData = [
  { id: "RMA-2214", order: "BS-10388", date: "June 03, 2026", status: "Approved", item: "DEWALT Mechanics Tool Set", reason: "Duplicate purchase", resolution: "Return label issued" },
  { id: "RMA-DRAFT", order: "BS-10431", date: "Draft", status: "Not Submitted", item: "Office supply restock", reason: "Buyer review needed", resolution: "Waiting for item selection" }
];

const notificationData = [
  { id: "NTF-10482", section: "inbox", type: "Approval", title: "Order BS-10482 needs approval", detail: "Purchasing Team submitted a fleet order above the $750 buyer limit.", time: "8 minutes ago", status: "Unread", href: "account-approvals.html", priority: "High", from: "Purchasing Team", to: "Operations Manager", direction: "received" },
  { id: "NTF-ADDR778", section: "inbox", type: "Address", title: "New ship-to address waiting", detail: "Temporary Project Site needs manager review before checkout can use it.", time: "36 minutes ago", status: "Unread", href: "account-address-approvals.html", priority: "High", from: "Purchasing Team", to: "Operations Manager", direction: "received" },
  { id: "NTF-Q8821", section: "inbox", type: "Quote", title: "Quote Q-8821 is ready for review", detail: "Warehouse shelving package includes freight estimate and contract pricing.", time: "Today, 10:24 AM", status: "Unread", href: "quote-detail.html?quote=Q-8821", priority: "Normal", from: "BuySupply Quotes Desk", to: "Luis Palomeque", direction: "received" },
  { id: "NTF-SENT10482", section: "sent", type: "Approval", title: "Order BS-10482 sent for approval", detail: "Waiting on Operations Manager before it becomes an order.", time: "Today, 9:18 AM", status: "Waiting on Manager", href: "approval-detail.html?approval=APR-10482", priority: "Normal", from: "Purchasing Team", to: "Operations Manager", direction: "sent" },
  { id: "NTF-SENTADDR778", section: "sent", type: "Address", title: "Temporary Project Site submitted", detail: "The new ship-to address is waiting for manager approval.", time: "Today, 8:54 AM", status: "Submitted", href: "account-address-approvals.html", priority: "Normal", from: "Purchasing Team", to: "Operations Manager", direction: "sent" },
  { id: "NTF-INV10431", section: "inbox", type: "Invoice", title: "Invoice INV-10431 is due July 07", detail: "Open balance is $428.15 on Net 30 terms.", time: "Yesterday", status: "Read", href: "invoice-detail.html?invoice=INV-10431", priority: "Normal", from: "BuySupply Billing", to: "AP Contact", direction: "received" },
  { id: "NTF-SHIP10388", section: "activity", type: "Shipment", title: "Order BS-10388 shipment update", detail: "Carrier scan received. Delivery window remains Thursday afternoon.", time: "June 22, 2026", status: "Logged", href: "order-detail.html?order=BS-10388", priority: "Normal", from: "BuySupply Shipping", to: "Operations Manager", direction: "received" },
  { id: "NTF-ACT10388", section: "activity", type: "Approval", title: "Order BS-10388 was approved", detail: "Operations Manager approved the tool crib reorder and it became an order.", time: "May 24, 2026", status: "Approved", href: "approval-detail.html?approval=APR-10388", priority: "Normal", from: "Operations Manager", to: "Purchasing Team", direction: "activity" }
];

const budgetData = [
  { id: "fleet", name: "Fleet Maintenance", owner: "Operations Manager", monthly: 8500, spent: 6280, pending: 1248.70, approver: "Operations Manager", code: "CC-FLEET" },
  { id: "facilities", name: "Facilities", owner: "Luis Palomeque", monthly: 6400, spent: 3795.22, pending: 4820.40, approver: "Luis Palomeque", code: "CC-FAC" },
  { id: "office", name: "Office Supplies", owner: "Purchasing Team", monthly: 2200, spent: 940.36, pending: 0, approver: "Operations Manager", code: "CC-OFFICE" }
];

const approvalData = [
  { id: "APR-10482", type: "Order", ref: "BS-10482", requester: "Purchasing Team", amount: 1248.70, limit: 750, status: "Pending Approval", reason: "Above buyer spending limit", submitted: "June 18, 2026", age: "7 days", route: "Purchasing Team > Operations Manager", nextApprover: "Operations Manager", costCenter: "CC-FLEET", budgetImpact: "Fleet Maintenance will move to 88% of monthly budget.", escalation: "Escalates to Admin after 48 hours." },
  { id: "APR-Q8821", type: "Quote", ref: "Q-8821", requester: "Luis Palomeque", amount: 4820.40, limit: 3000, status: "Pending Approval", reason: "Warehouse project exceeds location limit", submitted: "June 21, 2026", age: "4 days", route: "Requester > Admin Buyer", nextApprover: "Luis Palomeque", costCenter: "CC-FAC", budgetImpact: "Facilities would exceed monthly budget by $2,215.62.", escalation: "Admin review required before quote conversion." },
  { id: "APR-USER7", type: "User", ref: "Invite: Maria Gomez", requester: "Luis Palomeque", amount: 0, limit: 0, status: "Needs Review", reason: "New buyer access request", submitted: "June 24, 2026", age: "1 day", route: "Admin Buyer > Account Admin", nextApprover: "Luis Palomeque", costCenter: "User Access", budgetImpact: "Requested buyer limit is $500 for south service counter.", escalation: "No escalation. Admin access review required." }
];

const approvalHistoryData = [
  { id: "APR-10388", type: "Order", ref: "BS-10388", requester: "Purchasing Team", approver: "Operations Manager", status: "Approved", decided: "May 24, 2026 at 9:42 AM", amount: 2109.44, note: "Approved for Miami operations restock. PO-44821 attached." },
  { id: "APR-Q8719", type: "Quote", ref: "Q-8719", requester: "Luis Palomeque", approver: "Luis Palomeque", status: "Approved", decided: "May 18, 2026 at 2:16 PM", amount: 3186.20, note: "Converted to order after freight review." },
  { id: "APR-ADDR772", type: "Address", ref: "North Service Counter", requester: "Purchasing Team", approver: "Operations Manager", status: "Rejected", decided: "May 12, 2026 at 11:08 AM", amount: 0, note: "Duplicate ship-to already exists for this location." }
];

const addressApprovalData = [
  { id: "ADDR-778", location: "Temporary Project Site", requestedBy: "Purchasing Associate", address: "4500 Industrial Park Dr, Miami, FL 33142", status: "Pending Approval", notes: "Needed for one-time liftgate delivery" },
  { id: "ADDR-779", location: "South Service Counter", requestedBy: "Location Manager", address: "3100 NW 72nd Ave, Miami, FL 33122", status: "Approved", notes: "Permanent service counter delivery" }
];

const addressApprovalHistoryData = [
  { id: "ADDR-772", location: "North Service Counter", requestedBy: "Purchasing Team", reviewedBy: "Operations Manager", status: "Rejected", date: "May 12, 2026", notes: "Duplicate ship-to already exists for this location." },
  { id: "ADDR-771", location: "Fleet Yard Gate B", requestedBy: "Operations Manager", reviewedBy: "Operations Manager", status: "Approved", date: "May 05, 2026", notes: "Added with liftgate and call-ahead instructions." },
  { id: "ADDR-768", location: "Emergency Repair Site", requestedBy: "Purchasing Team", reviewedBy: "Luis Palomeque", status: "Approved", date: "April 28, 2026", notes: "Temporary address expired after order BS-10276 shipped." }
];

function approvalTargetLink(approval) {
  if (!approval) return "account-approvals.html";
  if (approval.type === "Order") return `order-detail.html?order=${approval.ref}`;
  if (approval.type === "Quote") return `quote-detail.html?quote=${approval.ref}`;
  return "account-users.html";
}

function approvalTargetLabel(approval) {
  if (!approval) return "Open";
  if (approval.type === "Order") return "View Order";
  if (approval.type === "Quote") return "View Quote";
  return "Review User";
}

function approvalStatusClass(status) {
  return status === "Approved" || status === "Order Created" ? "delivered" : status === "Rejected" ? "shipped" : "processing";
}

const approvalStateKey = "buysupply-v3-approval-state";

function loadApprovalState() {
  try {
    const saved = JSON.parse(localStorage.getItem(approvalStateKey) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    localStorage.removeItem(approvalStateKey);
    return {};
  }
}

function saveApprovalState(state) {
  localStorage.setItem(approvalStateKey, JSON.stringify(state));
}

function getAccountApprovals() {
  const state = loadApprovalState();
  const changed = state.changed || {};
  const extra = Array.isArray(state.extra) ? state.extra : [];
  return [...approvalData, ...extra].map((item) => ({
    ...item,
    ...(changed[item.id] || {})
  }));
}

function updateApprovalState(id, updates) {
  const state = loadApprovalState();
  state.changed = { ...(state.changed || {}), [id]: { ...((state.changed || {})[id] || {}), ...updates } };
  saveApprovalState(state);
}

function createCheckoutApproval(summary, po, roleKey, needsAddressApproval = false) {
  const state = loadApprovalState();
  const extra = Array.isArray(state.extra) ? state.extra : [];
  const nextNumber = 10520 + extra.length;
  const id = `APR-${nextNumber}`;
  const orderRef = `BS-${nextNumber}`;
  const role = accountRoleData[roleKey] || accountRoleData.associate;
  const reason = needsAddressApproval ? "New ship-to address requires approval" : `Order exceeds ${role.approvalLimit} buyer limit`;
  const newApproval = {
    id,
    type: "Order",
    ref: orderRef,
    requester: role.user,
    amount: summary.total,
    limit: roleKey === "associate" ? 750 : roleKey === "location-manager" ? 3000 : 0,
    status: "Pending Approval",
    reason,
    submitted: "June 25, 2026",
    age: "just now",
    route: `${role.user} > ${roleKey === "associate" ? "Operations Manager" : "Luis Palomeque"}`,
    nextApprover: roleKey === "associate" ? "Operations Manager" : "Luis Palomeque",
    costCenter: "CC-FLEET",
    budgetImpact: `Pending checkout total ${money(summary.total)} will count toward Fleet Maintenance after approval.`,
    escalation: "Escalates to Admin after 48 hours."
  };
  state.extra = [newApproval, ...extra.filter((item) => item.id !== id)];
  saveApprovalState(state);
  return newApproval;
}

function canViewOrder(roleKey, role, order) {
  if (!order) return false;
  if (roleKey === "admin") return true;
  if (roleKey === "location-manager") return order.location === "Miami Operations" || order.buyer === role.user;
  return order.buyer === role.user;
}

const accountRoleData = {
  admin: {
    label: "Admin",
    user: "Luis Palomeque",
    sees: "All company orders, every approval queue, users, addresses, invoices, and billing settings.",
    orderScope: "Company-wide",
    approvalLimit: "Unlimited",
    addressRule: "Can add and approve every ship-to address."
  },
  "location-manager": {
    label: "Location Manager",
    user: "Operations Manager",
    sees: "Their own orders plus all orders and address requests for assigned locations.",
    orderScope: "Miami Operations",
    approvalLimit: "$3,000",
    addressRule: "Can add and approve addresses for assigned locations."
  },
  associate: {
    label: "Purchase Associate",
    user: "Purchasing Team",
    sees: "Only orders they placed, saved lists shared with them, and their submitted requests.",
    orderScope: "My orders only",
    approvalLimit: "$750",
    addressRule: "New addresses must be submitted for manager approval."
  }
};

const accountPageAccess = {
  admin: ["overview", "orders", "approvals", "notifications", "notification-settings", "budgets", "business-settings", "downloads", "lists", "saved-lists", "addresses", "address-approvals", "users", "information", "payments", "invoices", "returns", "reviews", "newsletter", "quotes"],
  "location-manager": ["overview", "orders", "approvals", "notifications", "notification-settings", "budgets", "downloads", "lists", "saved-lists", "addresses", "address-approvals", "information", "returns", "reviews", "newsletter", "quotes"],
  associate: ["overview", "orders", "notifications", "notification-settings", "downloads", "lists", "saved-lists", "addresses", "information", "returns", "reviews", "newsletter", "quotes"]
};

function canAccessAccountPage(roleKey, pageKey) {
  return Boolean(accountPageAccess[roleKey]?.includes(pageKey));
}

function canApproveRequest(roleKey, role, approval) {
  if (roleKey === "admin") return true;
  if (roleKey === "location-manager") return approval.nextApprover === role.user || approval.costCenter === "CC-FLEET";
  return false;
}

const notificationStateKey = "buysupply-v3-notification-state";
const notificationPreferenceKey = "buysupply-v3-notification-preferences";

function loadNotificationState() {
  try {
    const saved = JSON.parse(localStorage.getItem(notificationStateKey) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch (error) {
    localStorage.removeItem(notificationStateKey);
    return {};
  }
}

function saveNotificationState(state) {
  localStorage.setItem(notificationStateKey, JSON.stringify(state));
}

function getAccountNotifications() {
  const state = loadNotificationState();
  return notificationData.map((item) => ({
    ...item,
    status: state[item.id]?.status || item.status,
    archived: Boolean(state[item.id]?.archived),
    readAt: state[item.id]?.readAt || ""
  })).filter((item) => !item.archived);
}

function notificationDirection(item, currentRole) {
  if (item.from === currentRole.user) return "sent";
  if (item.to === currentRole.user || item.to === "AP Contact") return "received";
  return item.direction || item.section || "received";
}

function notificationIcon(item) {
  return item.type === "Approval" ? "check-check" : item.type === "Address" ? "map-pin-check" : item.type === "Quote" ? "file-text" : item.type === "Invoice" ? "receipt-text" : item.type === "Shipment" ? "truck" : "activity";
}

function notificationSectionLabel(section) {
  return section === "sent" ? "Sent Request" : section === "activity" ? "Activity" : "Inbox";
}

function notificationActions(item) {
  if (item.section === "sent") {
    return `<a href="${item.href}">View Status</a><button type="button" data-account-toast="Follow-up message prepared for ${item.to}.">Follow Up</button><button type="button" data-cancel-sent-request="${item.id}">Cancel Request</button>`;
  }
  if (item.section === "activity") {
    return `<a href="${item.href}">View</a><button type="button" data-account-toast="Activity entry added to audit export.">Add to Export</button>`;
  }
  return `<a href="${item.href}">Open</a><button type="button" data-read-notification="${item.id}">${item.status === "Unread" ? "Mark Read" : "Read"}</button><button type="button" data-archive-notification="${item.id}">Archive</button>`;
}

function updateNotification(id, updates) {
  const state = loadNotificationState();
  state[id] = { ...(state[id] || {}), ...updates };
  saveNotificationState(state);
}

function updateAllNotifications(updates) {
  const state = loadNotificationState();
  notificationData.forEach((item) => {
    state[item.id] = { ...(state[item.id] || {}), ...updates };
  });
  saveNotificationState(state);
}

function loadNotificationPreferences() {
  const defaults = {
    approvals: true,
    addresses: true,
    quotes: true,
    invoices: false,
    decisions: true
  };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(notificationPreferenceKey) || "{}") };
  } catch (error) {
    localStorage.removeItem(notificationPreferenceKey);
    return defaults;
  }
}

function saveNotificationPreferences(form) {
  const preferences = {
    approvals: Boolean(form.querySelector('[name="approvals"]')?.checked),
    addresses: Boolean(form.querySelector('[name="addresses"]')?.checked),
    quotes: Boolean(form.querySelector('[name="quotes"]')?.checked),
    invoices: Boolean(form.querySelector('[name="invoices"]')?.checked),
    decisions: Boolean(form.querySelector('[name="decisions"]')?.checked)
  };
  localStorage.setItem(notificationPreferenceKey, JSON.stringify(preferences));
}

const accountUsers = [
  { id: "USR-1", name: "Luis Palomeque", email: "lpalomeque@outlook.com", role: "Admin", limit: "Unlimited", status: "Active" },
  { id: "USR-2", name: "Operations Manager", email: "operations@palomequesupply.example", role: "Location Manager", limit: "$3,000", status: "Active" },
  { id: "USR-3", name: "Purchasing Team", email: "purchasing@palomequesupply.example", role: "Purchase Associate", limit: "$750", status: "Active" },
  { id: "USR-4", name: "Maria Gomez", email: "maria.gomez@example.com", role: "Purchase Associate", limit: "$500", status: "Invite Pending" }
];

const savedListData = [
  { id: "fleet", name: "Fleet Maintenance", owner: "Operations Manager", items: ["BS-FLT-317", "BUS885464TRV", "BS-FLT-101"], cadence: "Monthly", approval: "Required above $1,500" },
  { id: "tool-crib", name: "Tool Crib", owner: "Purchasing Team", items: ["BUSB3224574GEC", "BUSB248154GEC", "BS-FLT-344"], cadence: "Quarterly", approval: "No approval under $750" },
  { id: "janitorial", name: "Janitorial", owner: "Luis Palomeque", items: ["BS-1001", "BS-1044", "BS-2208"], cadence: "Every 2 weeks", approval: "Contract substitutions allowed" }
];

function getDefaultCartItems() {
  return [
    { id: "BS-FLT-317", qty: 4 },
    { id: "BUS885464TRV", qty: 6 },
    { id: "BUSB248154GEC", qty: 1 }
  ].map((line) => {
    const product = findProduct(line.id);
    return product ? { ...product, qty: line.qty } : null;
  }).filter(Boolean);
}

function loadCart() {
  try {
    const raw = localStorage.getItem("buysupply-v3-cart");
    if (raw !== null) {
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved)) return [];
      return saved.map((line) => {
        const product = findProduct(line.id);
        return product ? { ...product, qty: Math.max(Number(line.qty) || 1, 1) } : null;
      }).filter(Boolean);
    }
  } catch (error) {
    localStorage.removeItem("buysupply-v3-cart");
  }
  return getDefaultCartItems();
}

function saveCart() {
  localStorage.setItem("buysupply-v3-cart", JSON.stringify(cart.map(({ id, qty }) => ({ id, qty }))));
}

function clearCart() {
  cart.splice(0, cart.length);
  saveCart();
  renderCart();
  renderCartPage();
}

function cartSubtotal() {
  return cart.reduce((sum, item) => sum + item.qty * item.price, 0);
}

function cartSummary() {
  const subtotal = cartSubtotal();
  const shipping = subtotal > 2500 ? 0 : 42;
  const tax = subtotal * 0.07;
  return {
    subtotal,
    shipping,
    tax,
    total: subtotal + shipping + tax
  };
}

function orderMinimumRemaining(subtotal = cartSubtotal()) {
  return Math.max(ORDER_MINIMUM - subtotal, 0);
}

function addItemsToCart(lines) {
  lines.forEach(({ id, qty = 1 }) => {
    const product = findProduct(id) || products.find((item) => item.id === id) || fleetProducts.find((item) => item.id === id);
    if (!product) return;
    const existing = cart.find((item) => item.id === id);
    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({ ...product, qty });
    }
  });
  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
}

function productMedia(product, className = "product-photo") {
  if (product.image) {
    return `<img class="${className}" src="${product.image}" alt="${product.name}" loading="lazy">`;
  }
  return `<div class="product-visual" style="--visual: ${product.color || "#088eff"}" aria-label="${product.name}">
    <i data-lucide="${product.icon || "package"}"></i>
  </div>`;
}

function getPdpMeta(product) {
  const fallbackId = product.id || "BS-ITEM";
  return {
    unspsc: product.unspsc || (product.categoryName?.includes("Fleet") ? "25170000" : product.categoryName?.includes("Tools") ? "27110000" : "44120000"),
    uom: product.uom || "Each",
    origin: product.origin || "United States / Imported",
    leadTime: product.leadTime || "Usually ships in 1-2 business days",
    shippingWeight: product.shippingWeight || "4.2 lb",
    dimensions: product.dimensions || "12 in W x 9 in D x 6 in H",
    warranty: product.warranty || "Manufacturer limited warranty",
    inventory: product.inventory || "42 available",
    warehouse: product.warehouse || "Ships from Southeast distribution center",
    reorderList: product.reorderList || "Fleet Maintenance Standard",
    minOrder: product.minOrder || "1",
    sourceSku: product.sourceSku || fallbackId.replace("BS-", "MFR-")
  };
}

function pickProducts(ids, fallbackIds = []) {
  return [...ids, ...fallbackIds].map(findProduct).filter(Boolean).filter((item, index, items) => {
    return items.findIndex((match) => match.id === item.id) === index;
  });
}

function renderMegaMenu(activeIndex = 0) {
  if (!megaCategoryList || !megaCategoryPanel) return;

  megaCategoryList.innerHTML = navSections.map((section, index) => `
    <button type="button" class="${index === activeIndex ? "active" : ""}" data-nav-index="${index}">
      <span class="mega-button-title">
        ${categoryMenuVisual(section.title, "mega-icon")}
        <span>${section.title}</span>
      </span>
      <span class="mega-count">${section.children.length}</span>
    </button>
  `).join("");

  const section = navSections[activeIndex];
  const isFleetSection = section.title === "Fleet & Vehicle Maintenance";
  const categoryLink = isFleetSection ? `href="fleet-vehicle-maintenance.html"` : `href="buysupply-mockup.html#products"`;
  const groups = section.children.length
    ? section.children.map(([title, ...children], groupIndex) => `
      <div class="mega-group">
        <div class="mega-group-head">
          ${submenuProductVisual(section.title, title, groupIndex)}
          <strong>${title}</strong>
        </div>
        ${children.length ? children.map((item) => `<a ${categoryLink}>${item}</a>`).join("") : `<a ${categoryLink}>Shop ${title}</a>`}
      </div>
    `).join("")
    : `<div class="mega-empty">Additional categories are available from the full catalog.</div>`;

  megaCategoryPanel.innerHTML = `
    <div class="mega-panel-head">
      <div class="mega-panel-title">
        ${categoryMenuVisual(section.title, "mega-panel-icon")}
        <h3>${section.title}</h3>
      </div>
      <a ${categoryLink}>Shop all</a>
    </div>
    <div class="mega-groups">${groups}</div>
  `;

  refreshIcons();
}

function renderProducts() {
  if (!productGrid) return;

  const category = featuredProductCategories.find((item) => item.id === activeFeaturedCategory) || featuredProductCategories[0];
  const visible = products.filter((product) => product.category === category.id);

  if (featuredCategoryTabs) {
    featuredCategoryTabs.innerHTML = featuredProductCategories.map((item) => `
      <button type="button" role="tab" aria-selected="${item.id === category.id}" class="${item.id === category.id ? "active" : ""}" data-featured-category="${item.id}">
        <i data-lucide="${item.icon}"></i>
        ${item.label}
        <span>${products.filter((product) => product.category === item.id).length}</span>
      </button>
    `).join("");
  }

  if (featuredBanner) {
    featuredBanner.href = category.href;
    featuredBanner.className = `featured-banner featured-banner-${category.theme}`;
    const image = featuredBanner.querySelector("[data-featured-banner-image]");
    if (image) {
      image.src = category.image;
      image.alt = category.imageAlt;
    }
    const eyebrow = featuredBanner.querySelector("[data-featured-banner-eyebrow]");
    const title = featuredBanner.querySelector("[data-featured-banner-title]");
    const description = featuredBanner.querySelector("[data-featured-banner-description]");
    const cta = featuredBanner.querySelector("[data-featured-banner-cta]");
    if (eyebrow) eyebrow.textContent = category.eyebrow;
    if (title) title.textContent = category.title;
    if (description) description.textContent = category.description;
    if (cta) cta.innerHTML = `${category.cta} <i data-lucide="arrow-right"></i>`;
  }

  productGrid.innerHTML = visible.map((product) => `
    <article class="product-card">
      <div class="product-image">
        ${product.image
          ? `<img class="product-photo" src="${product.image}" alt="${product.name}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('image-unavailable'); this.remove()">`
          : `<span class="product-image-unavailable">Product image coming soon</span>`}
      </div>
      <div class="product-body">
        <span class="sku">${product.id}</span>
        <span class="product-brand">${product.brand || "BuySupply preferred"}</span>
        <h3><a href="${productUrl(product.id)}">${product.name}</a></h3>
        <div class="rating">
          <i data-lucide="star"></i>
          <span>4.8 | Contract eligible</span>
        </div>
        <div class="price-row">
          <strong class="price">${money(product.price)}</strong>
          ${product.featuredDeal ? "" : `<span class="stock${product.availability === "Available to order" ? " available-to-order" : ""}">${product.availability || "In stock"}</span>`}
        </div>
        <button class="button primary" type="button" data-add="${product.id}">
          <i data-lucide="shopping-cart"></i>
          Add to Cart
        </button>
        <div class="product-tools">
          <button type="button">Add to Wish List</button>
          <button type="button">Add to Compare</button>
        </div>
      </div>
    </article>
  `).join("");

  productGrid.scrollLeft = 0;
  refreshIcons();
}

function renderFeaturedDeals() {
  if (!featuredDealGrid) return;

  const featuredProducts = products.filter((product) => product.featuredDeal);
  const featuredCategories = new Set(featuredProducts.map((product) => product.category));
  const relatedProducts = products.filter((product) => !product.featuredDeal && featuredCategories.has(product.category));
  const fallbackProducts = products.filter((product) => !product.featuredDeal && !featuredCategories.has(product.category));
  const buyerPicks = [...featuredProducts, ...relatedProducts, ...fallbackProducts].slice(0, 6);

  featuredDealGrid.innerHTML = buyerPicks.map((product) => `
    <article class="featured-deal-card">
      <a class="featured-deal-card-image" href="${productUrl(product.id)}" aria-label="View ${product.name}">
        <img src="${product.image}" alt="${product.name}" loading="lazy" decoding="async">
        <span>${product.dealLabel || "Related SKU"}</span>
      </a>
      <div class="featured-deal-card-body">
        <span class="featured-deal-brand">${product.brand}</span>
        <h3><a href="${productUrl(product.id)}">${product.name}</a></h3>
        <p>${product.summary || `A related ${product.categoryName || "business catalog"} item available through BuySupply sourcing.`}</p>
        <div class="featured-deal-card-meta">
          <strong>${money(product.price)}</strong>
          <span class="featured-deal-sku">SKU ${product.id}</span>
        </div>
        <div class="featured-deal-card-actions">
          <a class="button ghost" href="${productUrl(product.id)}">View product</a>
          <button class="button primary" type="button" data-add="${product.id}"><i data-lucide="shopping-cart"></i> Add</button>
        </div>
      </div>
    </article>
  `).join("");

  refreshIcons();
}

function renderFleetCategory() {
  if (fleetCategoryGrid) {
    fleetCategoryGrid.innerHTML = fleetCategories.map((category) => `
      <article class="fleet-category-card">
        ${category.image ? `<img class="fleet-category-photo" src="${category.image}" alt="${category.title}" loading="lazy">` : `<span class="fleet-category-icon" style="--visual: ${category.color}">
          <i data-lucide="${category.icon}"></i>
        </span>`}
        <div>
          <strong>${category.title}</strong>
          <span>${category.child}</span>
        </div>
        <small>${category.count} items</small>
      </article>
    `).join("");
  }

  if (fleetProductGrid) {
    fleetProductGrid.innerHTML = fleetProducts.map((product) => `
      <article class="fleet-product-card">
        <div class="fleet-product-visual" style="--visual: ${product.color}">
          ${product.image ? `<img src="${product.image}" alt="${product.name}" loading="lazy">` : `<i data-lucide="${product.icon}"></i>`}
        </div>
        <div class="fleet-product-copy">
          <span class="sku">${product.id}</span>
          <h3><a href="${productUrl(product.id)}">${product.name}</a></h3>
          <p>${product.brand}</p>
          <div class="fleet-product-meta">
            <span>${product.tag}</span>
            <span>Contract eligible</span>
          </div>
          <div class="price-row">
            <strong class="price">${money(product.price)}</strong>
            <span class="stock">In stock</span>
          </div>
          <button class="button primary" type="button" data-fleet-add="${product.id}">
            <i data-lucide="shopping-cart"></i>
            Add to Cart
          </button>
        </div>
      </article>
    `).join("");
  }

  refreshIcons();
}

function showFleetCategory() {
  if (!fleetCategorySection) return;

  fleetCategorySection?.classList.add("active");
  document.body.classList.add("category-view");
  navRow?.classList.remove("menu-open");
  menuToggle?.setAttribute("aria-expanded", "false");
  fleetCategorySection?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showHomePage(target = "#home") {
  if (document.body.dataset.page === "fleet-category") {
    window.location.href = `buysupply-mockup.html${target === "#home" ? "" : target}`;
    return;
  }

  document.body.classList.remove("category-view");
  fleetCategorySection?.classList.remove("active");
  navRow?.classList.remove("menu-open");
  menuToggle?.setAttribute("aria-expanded", "false");

  requestAnimationFrame(() => {
    document.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function addFleetToCart(id) {
  const product = findProduct(id) || fleetProducts.find((item) => item.id === id);
  if (!product) return;
  if (product.status === "discontinued") {
    showAccountToast(`${product.id} is discontinued. Open the product page to review its replacement.`);
    return;
  }

  const existing = cart.find((item) => item.id === id);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ ...product, qty: 1 });
  }

  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
  openCart();
}

function addAnyToCart(id) {
  const product = findProduct(id) || products.find((item) => item.id === id) || fleetProducts.find((item) => item.id === id);
  if (!product) return;
  if (product.status === "discontinued") {
    showAccountToast(`${product.id} is discontinued. Open the product page to review its replacement.`);
    return;
  }

  const existing = cart.find((item) => item.id === id);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ ...product, qty: 1 });
  }

  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
  openCart();
}

function renderProductDetail() {
  if (!productDetailRoot) return;

  const params = new URLSearchParams(window.location.search);
  const product = findProduct(params.get("sku")) || findProduct("BS-FLT-317") || unifiedProducts[0];
  const meta = getPdpMeta(product);
  const ensureGroup = (primaryIds, fallbackIds, limit = 6) => {
    const group = pickProducts(primaryIds || [], fallbackIds).filter((item) => item.id !== product.id);
    if (group.length) return group.slice(0, limit);
    return unifiedProducts.filter((item) => item.id !== product.id).slice(0, limit);
  };
  const isDiscontinued = product.status === "discontinued";
  const replacementPreview = params.get("replacement");
  const replacementProduct = isDiscontinued && replacementPreview !== "suggested" ? findProduct(product.replacedBy) : null;
  const suggestedReplacements = isDiscontinued && !replacementProduct
    ? ensureGroup(product.suggestedReplacements || product.similar || product.related, ["BS-FLT-318", "BS-FLT-101", "BS-FLT-344", "BUSB3224574GEC", "BUSB248154GEC"], 6)
    : [];
  const frequentlyBought = ensureGroup(product.frequentlyBought || product.related, ["BUS885464TRV", "BS-FLT-344", "BS-FLT-101"], 6);
  const similarProducts = ensureGroup(product.similar || product.replacements || product.related, ["BUSB3224574GEC", "BUSB248154GEC", "BS-FLT-318"], 6);
  const specs = product.specs || [
    ["Category", product.categoryName || product.category || "Business Supplies"],
    ["Brand", product.brand || "Buy Supply Preferred"],
    ["Stock Status", isDiscontinued ? "Discontinued" : "In stock"],
    ["Account Status", "Contract eligible"]
  ];
  const documents = product.documents || [
    { label: "Product Spec Sheet", url: product.sourceUrl || "#" },
    { label: "Business Quote Form", url: "quick-order.html" }
  ];
  const fullSpecs = [
    ["BuySupply SKU", product.id],
    ["Manufacturer Part Number", product.mfrModel || product.model || meta.sourceSku],
    ["UNSPSC", meta.unspsc],
    ["Unit of Measure", meta.uom],
    ["Minimum Order", meta.minOrder],
    ["Country of Origin", meta.origin],
    ["Shipping Weight", meta.shippingWeight],
    ["Shipping Dimensions", meta.dimensions],
    ["Warranty", meta.warranty],
    ...specs
  ];
  const renderRecommendationCard = (item) => `
    <article class="recommendation-card">
      <a href="${productUrl(item.id)}">${productMedia(item, "related-photo")}</a>
      <span class="sku">${item.id}</span>
      <h3><a href="${productUrl(item.id)}">${item.name}</a></h3>
      <small>${item.brand || "Buy Supply Preferred"}</small>
      <div class="price-row"><strong class="price">${money(item.price)}</strong><span class="stock">${item.status === "discontinued" ? "Discontinued" : "In stock"}</span></div>
      ${item.status === "discontinued" ? `<a class="button outline" href="${productUrl(item.id)}">View details</a>` : `<button class="button primary" type="button" data-any-add="${item.id}"><i data-lucide="shopping-cart"></i>Add</button>`}
    </article>
  `;
  const renderProductCarousel = ({ id, eyebrow, title, description, items, compact = false }) => `
    <section class="pdp-carousel-module${compact ? " compact" : ""}" aria-labelledby="${id}-title">
      <div class="pdp-carousel-heading">
        <div>
          <p class="eyebrow">${eyebrow}</p>
          <h2 id="${id}-title">${title}</h2>
          ${description ? `<p>${description}</p>` : ""}
        </div>
        <div class="pdp-carousel-controls" aria-label="${title} controls">
          <button class="icon-button" type="button" data-pdp-carousel-scroll="-1" data-carousel-target="${id}" aria-label="Previous ${title.toLowerCase()}"><i data-lucide="arrow-left"></i></button>
          <button class="icon-button" type="button" data-pdp-carousel-scroll="1" data-carousel-target="${id}" aria-label="Next ${title.toLowerCase()}"><i data-lucide="arrow-right"></i></button>
        </div>
      </div>
      <div class="pdp-product-carousel" id="${id}" role="region" aria-label="${title}" tabindex="0">
        ${items.map(renderRecommendationCard).join("")}
      </div>
      <p class="visually-hidden" aria-live="polite" data-pdp-carousel-status="${id}">${items.length} products available in this carousel.</p>
    </section>
  `;

  document.title = `${product.name} | BuySupply.com Mockup`;
  productDetailRoot.innerHTML = `
    <div class="breadcrumbs">
      <a href="buysupply-mockup.html">Home</a>
      <span>/</span>
      <a href="fleet-vehicle-maintenance.html">${product.categoryName || product.category || "Catalog"}</a>
      <span>/</span>
      <span>${product.id}</span>
    </div>
    <section class="pdp-hero">
      <div class="pdp-gallery">
        <div class="pdp-main-image">${productMedia(product, "pdp-photo")}</div>
        <div class="pdp-thumbs">
          <button type="button">${productMedia(product, "pdp-thumb-photo")}</button>
          <button type="button"><i data-lucide="${product.icon || "package"}"></i></button>
          <button type="button"><i data-lucide="file-text"></i></button>
        </div>
      </div>
      <div class="pdp-summary">
        ${isDiscontinued ? `<span class="product-status discontinued"><i data-lucide="circle-slash-2"></i>Discontinued</span>` : `<span class="product-status"><i data-lucide="circle-check"></i>Available</span>`}
        <span class="sku">${product.id} | Mfr. Model ${product.mfrModel || product.model || "N/A"}</span>
        <h1>${product.name}</h1>
        <p>${product.summary || "Business-ready catalog item for approved account purchasing."}</p>
        <div class="rating">
          <i data-lucide="star"></i>
          <span>4.8 | Contract eligible | Source: <a href="${product.sourceUrl || "#"}" target="_blank" rel="noopener">${product.sourceName || "Product reference"}</a></span>
        </div>
        ${isDiscontinued ? `
          <div class="pdp-price-card discontinued-price-card">
            <div class="fulfillment-strip"><span><i data-lucide="circle-slash-2"></i>No longer available to order</span><span><i data-lucide="badge-info"></i>This page remains available for records and part matching</span></div>
            <p class="discontinued-message">This item has been discontinued by the manufacturer. Your product details and documentation remain here. There is no redirect.</p>
            ${replacementProduct ? `
              <article class="replacement-inline">
                ${productMedia(replacementProduct, "related-photo")}
                <div>
                  <span class="replacement-relation"><i data-lucide="badge-check"></i>Direct replacement</span>
                  <strong><a href="${productUrl(replacementProduct.id)}">${replacementProduct.name}</a></strong>
                  <small>${replacementProduct.id} · ${money(replacementProduct.price)} · In stock</small>
                  <p>Curated as the current successor to this discontinued SKU.</p>
                </div>
                <a class="button primary" href="${productUrl(replacementProduct.id)}">View replacement</a>
              </article>
              <div class="pdp-actions"><button class="button outline" type="button" data-open-replacement>Review replacement details</button><a class="button outline" href="help-me-source.html">Ask a sourcing specialist</a></div>
            ` : suggestedReplacements.length ? `
              ${renderProductCarousel({
                id: "suggested-replacements",
                eyebrow: "Close matches",
                title: "Suggested replacements",
                description: "These products are similar options, not exact successors. Compare specifications and compatibility before ordering.",
                items: suggestedReplacements,
                compact: true
              })}
              <div class="pdp-actions"><a class="button outline" href="help-me-source.html">Need help confirming a match?</a></div>
            ` : `<div class="pdp-actions"><a class="button primary" href="help-me-source.html">Ask us to source a replacement</a></div>`}
          </div>` : `
          <div class="pdp-price-card">
            <div class="fulfillment-strip"><span><i data-lucide="warehouse"></i>${meta.inventory}</span><span><i data-lucide="truck"></i>${meta.leadTime}</span><span><i data-lucide="map-pin"></i>${meta.warehouse}</span></div>
            <div><span>Business price</span><strong>${money(product.price)}</strong></div>
            <p>Sign in for customer-specific pricing, tax exemption, saved lists, and invoice terms.</p>
            <label>Qty <input type="number" min="1" value="1" data-pdp-qty></label>
            <div class="pdp-actions"><button class="button primary" type="button" data-any-add="${product.id}"><i data-lucide="shopping-cart"></i>Add to Cart</button><a class="button outline" href="quick-order.html">Request Bulk Quote</a></div>
          </div>`}
      </div>
    </section>
    <section class="pdp-grid">
      <article class="pdp-panel">
        <h2>Product Details</h2>
        <ul class="pdp-bullets">${(product.bullets || []).map((item) => `<li>${item}</li>`).join("")}</ul>
      </article>
      <article class="pdp-panel">
        <h2>Specifications</h2>
        <dl class="spec-list">${fullSpecs.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join("")}</dl>
      </article>
      <article class="pdp-panel">
        <h2>Documents</h2>
        <div class="document-list">${documents.map((doc) => `<a href="${doc.url}" target="_blank" rel="noopener"><i data-lucide="file-text"></i>${doc.label}</a>`).join("")}</div>
      </article>
      <article class="pdp-panel">
        <h2>Business Purchasing</h2>
        <div class="purchasing-list">
          <span><i data-lucide="building-2"></i> Account checkout required</span>
          <span><i data-lucide="receipt-text"></i> Tax exempt support</span>
          <span><i data-lucide="users"></i> Multi-user approvals</span>
          <span><i data-lucide="repeat"></i> Reorder list compatible</span>
          <span><i data-lucide="list-checks"></i> Default list: ${meta.reorderList}</span>
        </div>
      </article>
    </section>
    <section class="pdp-support-band">
      <div>
        <p class="eyebrow">Sourcing support</p>
        <h2>Need help matching a part?</h2>
        <p>Upload a photo, send a manufacturer part number, or request help finding an equivalent item for your approved account.</p>
      </div>
      <div class="support-actions">
        <a class="button primary" href="quick-order.html"><i data-lucide="file-up"></i>Upload List</a>
        <a class="button outline" href="mailto:sourcing@buysupply.com"><i data-lucide="mail"></i>Email Sourcing</a>
        <a class="button outline" href="tel:6462132345"><i data-lucide="phone"></i>Call 646.213.2345</a>
      </div>
    </section>
    ${isDiscontinued ? (replacementProduct ? renderProductCarousel({
      id: "similar-equivalent-items",
      eyebrow: "Compare alternatives",
      title: "Similar or equivalent items",
      description: "These are close catalog matches and are not the designated direct replacement shown above.",
      items: similarProducts
    }) : "") : `
      <section class="recommendation-section">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Recommended</p>
            <h2>Frequently bought together</h2>
          </div>
        </div>
        <div class="recommendation-grid">${frequentlyBought.map(renderRecommendationCard).join("")}</div>
      </section>
      ${renderProductCarousel({
        id: "similar-items",
        eyebrow: "Compare",
        title: "Similar items",
        description: "Compare other products in this category.",
        items: similarProducts
      })}
    `}
    <aside class="sticky-pdp-bar" data-sticky-pdp-bar>
      <div class="sticky-pdp-info">
        ${productMedia(product, "sticky-pdp-photo")}
        <div><strong>${product.name}</strong><span>${product.id} | ${money(product.price)}</span></div>
      </div>
      ${isDiscontinued
        ? (replacementProduct
          ? `<span></span><a class="button primary" href="${productUrl(replacementProduct.id)}">View direct replacement</a><button class="button outline" type="button" data-open-replacement>Details</button>`
          : `<span></span><a class="button primary" href="#suggested-replacements">Compare close matches</a><a class="button outline" href="help-me-source.html">Help Me Source</a>`)
        : `<label>Qty <input type="number" min="1" value="1"></label><button class="button primary" type="button" data-any-add="${product.id}"><i data-lucide="shopping-cart"></i>Add to Cart</button><a class="button outline" href="quick-order.html">Request Quote</a>`}
    </aside>
    ${isDiscontinued && replacementProduct ? `
      <section class="business-modal-backdrop replacement-modal" data-replacement-modal hidden>
        <div class="business-modal" role="dialog" aria-modal="true" aria-labelledby="replacementTitle">
          <div class="business-modal-head"><div><p class="eyebrow">Product update</p><h2 id="replacementTitle">This product has been replaced</h2></div><button class="icon-button" type="button" data-close-replacement aria-label="Close replacement notice"><i data-lucide="x"></i></button></div>
          <p class="business-modal-copy">${product.name} (${product.id}) is discontinued. The current replacement below is available to review and order.</p>
          <article class="replacement-modal-product">${productMedia(replacementProduct, "related-photo")}<div><span class="sku">${replacementProduct.id}</span><h3>${replacementProduct.name}</h3><p>${replacementProduct.summary || "Current replacement recommended for this discontinued item."}</p><div class="replacement-modal-price"><strong class="price">${money(replacementProduct.price)}</strong><span class="stock">In stock</span></div></div></article>
          <div class="business-modal-actions"><button class="button ghost" type="button" data-close-replacement>Stay on this page</button><a class="button primary" href="${productUrl(replacementProduct.id)}">View replacement product <i data-lucide="arrow-right"></i></a></div>
        </div>
      </section>` : ""}
  `;
  refreshIcons();
  initializeStickyPdpBar();
  if (isDiscontinued && replacementProduct) requestAnimationFrame(() => setReplacementModal(true));
}

function renderSearchResults() {
  if (!searchResultsRoot) return;

  const params = new URLSearchParams(window.location.search);
  const query = (params.get("q") || "fleet maintenance").trim();
  const normalized = query.toLowerCase();
  const results = unifiedProducts.filter((item) => {
    const haystack = `${item.id} ${item.name} ${item.brand || ""} ${item.categoryName || ""} ${item.category || ""} ${item.subcategory || ""}`.toLowerCase();
    return haystack.includes(normalized) || normalized.split(/\s+/).some((part) => part.length > 2 && haystack.includes(part));
  }).slice(0, 12);
  const visible = results.length ? results : unifiedProducts.slice(0, 8);

  searchResultsRoot.innerHTML = `
    <div class="breadcrumbs">
      <a href="buysupply-mockup.html">Home</a>
      <span>/</span>
      <span>Search</span>
    </div>
    <section class="search-page-head">
      <div>
        <p class="eyebrow">Search results</p>
        <h1>${results.length ? `Results for "${query}"` : `No exact results for "${query}"`}</h1>
        <p>${results.length ? `${results.length} matching business catalog items.` : "Showing recommended alternatives from the catalog."}</p>
      </div>
      <a class="button primary" href="quick-order.html"><i data-lucide="table-properties"></i>Bulk Order</a>
    </section>
    <section class="search-layout">
      <aside class="category-filters">
        <div class="filter-panel-head"><h3>Refine</h3><button type="button">Clear all</button></div>
        <div class="filter-panel"><strong>Availability</strong><label><input type="checkbox" checked> In stock <span>${visible.length}</span></label><label><input type="checkbox"> Contract pricing <span>7</span></label></div>
        <div class="filter-panel"><strong>Category</strong><label><input type="checkbox"> Fleet & Vehicle <span>8</span></label><label><input type="checkbox"> Tools <span>2</span></label><label><input type="checkbox"> Office <span>2</span></label></div>
        <div class="filter-panel"><strong>Documents</strong><label><input type="checkbox"> SDS available <span>2</span></label><label><input type="checkbox"> Spec sheet <span>5</span></label></div>
      </aside>
      <div class="search-results-list">
        <div class="category-toolbar">
          <div><strong>${visible.length} items</strong><span>Sorted by relevance</span></div>
          <div class="toolbar-actions"><button type="button"><i data-lucide="layout-grid"></i></button><button type="button"><i data-lucide="list"></i></button><select><option>Sort by Relevance</option><option>Price: Low to High</option></select></div>
        </div>
        ${visible.map((item) => `
          <article class="search-result-card">
            <a class="search-result-image" href="${productUrl(item.id)}">${productMedia(item, "search-photo")}</a>
            <div>
              <span class="sku">${item.id} | ${item.brand || "Buy Supply Preferred"}</span>
              <h2><a href="${productUrl(item.id)}">${item.name}</a></h2>
              <p>${item.summary || "Business catalog item with account checkout support."}</p>
              <div class="fleet-product-meta"><span>${item.categoryName || item.category || "Catalog"}</span><span>Contract eligible</span></div>
            </div>
            <div class="search-buy-box">
              <strong>${money(item.price)}</strong>
              <span class="stock">In stock</span>
              <button class="button primary" type="button" data-any-add="${item.id}"><i data-lucide="shopping-cart"></i>Add</button>
            </div>
          </article>
        `).join("")}
      </div>
    </section>
  `;
  refreshIcons();
}

function renderQuickOrder() {
  if (!quickOrderRoot) return;

  const defaults = ["BS-FLT-317", "BUS885464TRV", "BUSB3224574GEC", "BUSB248154GEC"].map(findProduct).filter(Boolean);
  quickOrderRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><span>Bulk Order</span></div>
    <nav class="purchase-workflow-switcher" aria-label="Purchasing tools">
      <a class="active" href="quick-order.html"><i data-lucide="table-properties"></i><span><strong>Bulk Order</strong><small>Order known items and SKUs</small></span></a>
      <a href="help-me-source.html"><i data-lucide="package-search"></i><span><strong>Help Me Source</strong><small>Send files, links, or a description</small></span></a>
    </nav>
    <section class="quick-order-head">
      <div>
        <p class="eyebrow">Quick order</p>
        <h1>Enter SKUs, upload a list, or request a quote.</h1>
        <p>Built for procurement teams placing repeat orders from item numbers, manufacturer part numbers, or saved purchasing lists.</p>
      </div>
      <button class="button secondary" type="button" data-open-register>Create Business Account</button>
    </section>
    <section class="quick-order-layout">
      <div class="quick-order-panel">
        <div class="quick-toolbar">
          <strong>SKU entry</strong>
          <button type="button" data-add-quick-row><i data-lucide="plus"></i>Add Row</button>
        </div>
        <div class="quick-order-table">
          <div class="quick-row quick-head"><span>Item / SKU</span><span>Qty</span><span>Matched item</span><span></span></div>
          ${defaults.map((item, index) => `
            <div class="quick-row" data-quick-row>
              <input type="text" value="${item.id}" aria-label="SKU ${index + 1}">
              <input type="number" min="1" value="${index + 1}" aria-label="Quantity ${index + 1}">
              <a href="${productUrl(item.id)}">${item.name}</a>
              <button type="button" data-any-add="${item.id}">Add</button>
            </div>
          `).join("")}
        </div>
        <div class="quick-actions">
          <button class="button primary" type="button" data-add-quick-defaults><i data-lucide="shopping-cart"></i>Add Matched Items to Cart</button>
          <button class="button outline" type="button"><i data-lucide="upload"></i>Upload CSV</button>
        </div>
      </div>
      <aside class="quote-panel">
        <h2>Request a bulk quote</h2>
        <p>For 12+ units, mixed pallet requests, or sourcing products not listed in the catalog.</p>
        <label>Company Email<input type="email" placeholder="purchasing@company.com"></label>
        <label>Needed By<input type="date"></label>
        <label>Notes<textarea placeholder="Paste manufacturer part numbers, target quantities, or delivery requirements."></textarea></label>
        <button class="button primary full" type="button" data-open-register>Submit Quote Request</button>
        <a class="source-assist-link" href="help-me-source.html"><i data-lucide="paperclip"></i><span><strong>Don't have SKUs?</strong><small>Upload a spreadsheet, PDF, screenshot, or product links instead.</small></span><i data-lucide="arrow-right"></i></a>
      </aside>
    </section>
  `;
  refreshIcons();
}

function escapeSourceText(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function formatSourceFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderSourceFileList() {
  const list = document.querySelector("[data-source-file-list]");
  const count = document.querySelector("[data-source-file-count]");
  if (!list || !count) return;

  count.textContent = sourceRequestFiles.length
    ? `${sourceRequestFiles.length} file${sourceRequestFiles.length === 1 ? "" : "s"} attached`
    : "No files attached yet";
  list.innerHTML = sourceRequestFiles.map((file, index) => `
    <li>
      <span class="source-file-icon"><i data-lucide="${file.type.startsWith("image/") ? "image" : file.name.toLowerCase().endsWith(".pdf") ? "file-text" : "sheet"}"></i></span>
      <span><strong>${escapeSourceText(file.name)}</strong><small>${formatSourceFileSize(file.size)} · ${sourceRequestQuoteFiles.has(`${file.name}:${file.size}`) ? "Quote for price review" : "Ready to send"}</small></span>
      <button type="button" data-remove-source-file="${index}" aria-label="Remove ${escapeSourceText(file.name)}"><i data-lucide="x"></i></button>
    </li>
  `).join("");
  const quoteReview = document.querySelector("[data-source-quote-review]");
  if (quoteReview) quoteReview.hidden = sourceRequestQuoteFiles.size === 0;
  refreshIcons();
}

function addSourceFiles(files, options = {}) {
  const allowedExtensions = /\.(pdf|xls|xlsx|csv|doc|docx|png|jpe?g|webp|heic)$/i;
  const feedback = document.querySelector("[data-source-upload-feedback]");
  feedback?.classList.remove("is-success");
  const incoming = [...files];
  const rejected = incoming.filter((file) => !allowedExtensions.test(file.name) || file.size > 25 * 1024 * 1024);
  const accepted = incoming.filter((file) => allowedExtensions.test(file.name) && file.size <= 25 * 1024 * 1024);

  accepted.forEach((file) => {
    const duplicate = sourceRequestFiles.some((item) => item.name === file.name && item.size === file.size);
    if (!duplicate && sourceRequestFiles.length < 10) sourceRequestFiles.push(file);
    if (options.quote && sourceRequestFiles.some((item) => item.name === file.name && item.size === file.size)) {
      sourceRequestQuoteFiles.add(`${file.name}:${file.size}`);
    }
  });

  if (feedback) {
    feedback.textContent = rejected.length
      ? `${rejected.length} file${rejected.length === 1 ? " was" : "s were"} skipped. Use a supported format up to 25 MB.`
      : sourceRequestFiles.length >= 10
        ? "Maximum of 10 files attached."
        : "";
  }
  renderSourceFileList();
}

function initializeSourceUploader() {
  const dropZone = document.querySelector("[data-source-drop]");
  const fileInputs = document.querySelectorAll("[data-source-files]");
  const wizard = document.querySelector("[data-source-wizard]");
  if (!fileInputs.length) return;

  fileInputs.forEach((fileInput) => fileInput.addEventListener("change", () => {
    addSourceFiles(fileInput.files || [], { quote: fileInput.hasAttribute("data-source-quote-files") });
    fileInput.value = "";
  }));

  if (wizard && !wizard.dataset.clipboardReady) {
    wizard.dataset.clipboardReady = "true";
    wizard.addEventListener("paste", (event) => {
      if (sourceRequestStep !== 1) return;

      const imageItems = [...(event.clipboardData?.items || [])]
        .filter((item) => item.kind === "file" && /^image\/(png|jpe?g|webp)$/i.test(item.type));
      if (!imageItems.length) return;

      event.preventDefault();
      const pastedAt = Date.now();
      const pastedFiles = imageItems.map((item, index) => {
        const image = item.getAsFile();
        if (!image) return null;
        const extension = image.type.toLowerCase().includes("jpeg") ? "jpg" : image.type.split("/")[1].toLowerCase();
        return new File([image], `pasted-screenshot-${pastedAt}-${index + 1}.${extension}`, {
          type: image.type,
          lastModified: pastedAt
        });
      }).filter(Boolean);

      const fileCountBeforePaste = sourceRequestFiles.length;
      addSourceFiles(pastedFiles);
      const addedCount = sourceRequestFiles.length - fileCountBeforePaste;
      const feedback = document.querySelector("[data-source-upload-feedback]");
      if (feedback && addedCount) {
        feedback.classList.add("is-success");
        feedback.textContent = `${addedCount} screenshot${addedCount === 1 ? "" : "s"} pasted and attached.`;
      }
    });
  }

  if (!dropZone) return;
  ["dragenter", "dragover"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  }));
  ["dragleave", "drop"].forEach((eventName) => dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  }));
  dropZone.addEventListener("drop", (event) => addSourceFiles(event.dataTransfer?.files || []));
}

function setSourceWizardOpen(open) {
  const wizard = document.querySelector("[data-source-wizard]");
  if (!wizard) return;
  wizard.hidden = !open;
  document.body.classList.toggle("source-wizard-open", open);
  if (open) window.setTimeout(() => wizard.querySelector("[data-source-wizard-close]")?.focus(), 0);
}

function sourceStepHasMaterial(form) {
  return Boolean(form.elements.description.value.trim() || form.elements.productUrls.value.trim() || sourceRequestFiles.length);
}

function setSourceRequestStep(nextStep) {
  const form = document.querySelector("[data-source-form]");
  if (!form) return;
  const error = form.querySelector("[data-source-form-error]");

  if (nextStep > sourceRequestStep && sourceRequestStep === 1 && !sourceStepHasMaterial(form)) {
    error.hidden = false;
    error.textContent = "Upload a list, screenshot, or quote, add a product URL, or describe what you need before continuing.";
    return;
  }

  if (nextStep > sourceRequestStep && sourceRequestStep === 2) {
    const requiredFields = [...form.querySelectorAll('[data-source-panel="2"] [required]')];
    const firstInvalid = requiredFields.find((field) => !field.checkValidity());
    if (firstInvalid) {
      error.hidden = false;
      error.textContent = "Enter a valid email, phone number, and 5-digit delivery ZIP code to continue.";
      firstInvalid.reportValidity();
      return;
    }
  }

  sourceRequestStep = Math.min(3, Math.max(1, nextStep));
  error.hidden = true;
  form.querySelectorAll("[data-source-panel]").forEach((panel) => {
    panel.hidden = Number(panel.dataset.sourcePanel) !== sourceRequestStep;
  });
  form.querySelectorAll("[data-source-progress]").forEach((item) => {
    const itemStep = Number(item.dataset.sourceProgress);
    item.classList.toggle("active", itemStep === sourceRequestStep);
    item.classList.toggle("complete", itemStep < sourceRequestStep);
  });
  const title = form.querySelector(`[data-source-panel="${sourceRequestStep}"] h2`);
  title?.focus({ preventScroll: true });
}

function renderHelpMeSource() {
  if (!sourceRequestRoot) return;
  sourceRequestFiles = [];
  sourceRequestQuoteFiles = new Set();
  sourceRequestStep = 1;
  sourceRequestRoot.innerHTML = `
    <section class="source-assistant-landing">
      <div class="shell source-assistant-banner">
        <div class="source-assistant-copy">
          <p class="eyebrow">BuySupply sourcing assistance</p>
          <h1>Not sure what to order? We can help.</h1>
          <p>Share whatever you have: a product list, link, screenshot, existing quote, or short description.</p>
          <p class="source-specialist-promise"><i data-lucide="sparkles"></i><strong>A sourcing specialist will do the research and send options for your review.</strong></p>
          <button class="button primary" type="button" data-source-wizard-open>Start a sourcing request <i data-lucide="arrow-right"></i></button>
          <a class="source-price-route" href="business-supply-price-comparison.html"><i data-lucide="badge-dollar-sign"></i>Already know the exact items and prices? Challenge our pricing.</a>
          <small><i data-lucide="shield-check"></i> No purchase is made when you submit a request.</small>
        </div>
        <div class="source-assistant-photo">
          <img src="assets/source/sourcing-specialist-branded-v2.png" alt="A BuySupply sourcing specialist wearing a branded polo">
        </div>
      </div>
      <div class="shell source-assistant-steps" aria-label="How sourcing assistance works">
        <span><strong>1. Show us what you need</strong><small>Files, links, screenshots, quotes, or a description</small></span>
        <span><strong>2. Tell us where to follow up</strong><small>Contact details and delivery ZIP</small></span>
        <span><strong>3. Choose your match preference</strong><small>Equivalent options or exact manufacturer</small></span>
      </div>
    </section>

    <div class="source-wizard-backdrop" data-source-wizard>
      <section class="source-wizard" role="dialog" aria-modal="true" aria-labelledby="sourceWizardTitle">
        <header class="source-wizard-header">
          <div><p class="eyebrow">Help Me Source</p><strong>Three quick steps</strong></div>
          <button type="button" data-source-wizard-close aria-label="Close sourcing request"><i data-lucide="x"></i></button>
        </header>
        <nav class="source-wizard-progress" aria-label="Request progress">
          <span class="active" data-source-progress="1"><b>1</b><em>Products</em></span>
          <span data-source-progress="2"><b>2</b><em>Contact & delivery</em></span>
          <span data-source-progress="3"><b>3</b><em>Preferences</em></span>
        </nav>

        <form class="source-wizard-form" id="sourceRequestForm" data-source-form novalidate>
          <div class="source-wizard-panel" data-source-panel="1">
            <p class="source-step-kicker">Step 1 of 3</p>
            <h2 id="sourceWizardTitle" tabindex="-1">What are you looking for?</h2>
            <p class="source-step-intro">Share whatever you have. Upload a product list, paste product links, add photos or screenshots, or describe what you need. You can combine options.</p>
            <a class="source-challenge-route" href="business-supply-price-comparison.html"><i data-lucide="badge-dollar-sign"></i><span><strong>Want us to compare your current supplier pricing?</strong><small>Use the BuySupply Price Challenge for five exact products and a written side-by-side comparison.</small></span><i data-lucide="arrow-right"></i></a>

            <div class="source-method-grid">
              <label class="source-method-card" data-source-drop>
                <input type="file" multiple hidden data-source-files accept=".pdf,.xls,.xlsx,.csv,.doc,.docx">
                <i data-lucide="file-up"></i><strong>Upload a product list</strong><small>PDF, Excel, CSV, or Word</small><span>Choose files</span>
              </label>
              <button class="source-method-card" type="button" data-source-focus-urls>
                <i data-lucide="link-2"></i><strong>Provide product URLs</strong><small>Manufacturer, supplier, or marketplace links</small><span>Add links</span>
              </button>
              <label class="source-method-card">
                <input type="file" multiple hidden data-source-files accept=".png,.jpg,.jpeg,.webp,.heic">
                <i data-lucide="scan-line"></i><strong>Add photos or screenshots</strong><small>Choose an image, or press Ctrl+V / Cmd+V anywhere in this step</small><span>Choose images</span>
              </label>
              <label class="source-method-card source-quote-card">
                <input type="file" multiple hidden data-source-files data-source-quote-files accept=".pdf,.xls,.xlsx,.csv,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic">
                <i data-lucide="badge-dollar-sign"></i><strong>Upload an existing quote</strong><small>We'll compare products, quantities, shipping, and total delivered price</small><span>See if we can improve it</span>
              </label>
            </div>

            <div class="source-quote-review" data-source-quote-review role="status" hidden>
              <i data-lucide="badge-check"></i>
              <div><strong>Quote review requested</strong><p>Our team will verify the products, package quantities, availability, shipping, and total delivered cost. We’ll let you know whether BuySupply can offer a better option.</p></div>
            </div>

            <p class="source-upload-feedback" data-source-upload-feedback aria-live="polite"></p>
            <div class="source-file-summary"><strong data-source-file-count>No files attached yet</strong><small>Up to 10 files, 25 MB each</small></div>
            <ul class="source-file-list" data-source-file-list></ul>

            <label class="source-field source-url-field">Product URLs <span>Optional</span><textarea name="productUrls" rows="3" placeholder="Paste one product URL per line"></textarea></label>
            <div class="source-description-option">
              <span><i data-lucide="message-square-text"></i></span>
              <label class="source-field">You can also describe what you're looking for and we can source it! <span>Optional</span><textarea name="description" rows="4" placeholder="Example: We need 24 outdoor safety cones and two compatible storage racks. Equivalent brands are okay."></textarea></label>
            </div>
            <div class="source-wizard-actions"><span></span><button class="button primary" type="button" data-source-next="2">Continue to contact details <i data-lucide="arrow-right"></i></button></div>
          </div>

          <div class="source-wizard-panel" data-source-panel="2" hidden>
            <p class="source-step-kicker">Step 2 of 3</p>
            <h2 tabindex="-1">How should we reach you?</h2>
            <p class="source-step-intro">We use these details only to clarify your request and confirm delivery availability.</p>
            <div class="source-field-grid">
              <label class="source-field">Email address<input name="email" type="email" required autocomplete="email" placeholder="name@company.com"></label>
              <label class="source-field">Phone number<input name="phone" type="tel" required autocomplete="tel" placeholder="(000) 000-0000"></label>
              <label class="source-field">Your name <span>Optional</span><input name="contactName" type="text" autocomplete="name" placeholder="Full name"></label>
              <label class="source-field">Company <span>Optional</span><input name="company" type="text" autocomplete="organization" placeholder="Company or organization"></label>
            </div>
            <div class="source-address-block">
              <h3>Delivery location</h3><p>Only the ZIP code is required. The rest can help us estimate availability and freight.</p>
              <label class="source-field source-zip-field">ZIP code<input name="postalCode" type="text" required inputmode="numeric" autocomplete="postal-code" pattern="[0-9]{5}(-[0-9]{4})?" maxlength="10" placeholder="00000"></label>
              <div class="source-field-grid">
                <label class="source-field">Street address <span>Optional</span><input name="street" type="text" autocomplete="street-address" placeholder="Street address"></label>
                <label class="source-field">City <span>Optional</span><input name="city" type="text" autocomplete="address-level2" placeholder="City"></label>
                <label class="source-field">State <span>Optional</span><input name="state" type="text" autocomplete="address-level1" maxlength="2" placeholder="NY"></label>
              </div>
            </div>
            <div class="source-wizard-actions"><button class="button outline" type="button" data-source-back="1"><i data-lucide="arrow-left"></i> Back</button><button class="button primary" type="button" data-source-next="3">Continue <i data-lucide="arrow-right"></i></button></div>
          </div>

          <div class="source-wizard-panel" data-source-panel="3" hidden>
            <p class="source-step-kicker">Step 3 of 3</p>
            <h2 tabindex="-1">What kind of match works for you?</h2>
            <p class="source-step-intro">Choose the option that best fits this request. You will review every recommendation before purchasing.</p>
            <div class="source-match-options">
              <label><input type="radio" name="matchPreference" value="equivalent" checked><span><i data-lucide="shuffle"></i><strong>Similar or equivalent products are acceptable</strong><small>Show comparable brands or substitutes when they offer a better fit, price, or availability.</small></span></label>
              <label><input type="radio" name="matchPreference" value="exact"><span><i data-lucide="badge-check"></i><strong>Exact manufacturer match required</strong><small>Only source the requested manufacturer or exact specified product.</small></span></label>
            </div>
            <div class="source-review-note"><i data-lucide="user-round-check"></i><div><strong>A real sourcing specialist reviews every request.</strong><p>We'll contact you if anything is unclear, then share suggested products or a quote. Submitting does not place an order.</p></div></div>
            <div class="source-wizard-actions"><button class="button outline" type="button" data-source-back="2"><i data-lucide="arrow-left"></i> Back</button><button class="button primary" type="submit">Send request <i data-lucide="send"></i></button></div>
          </div>
          <div class="source-form-error" data-source-form-error hidden role="alert"></div>
        </form>
      </section>
    </div>
  `;
  refreshIcons();
  initializeSourceUploader();
  document.body.classList.add("source-wizard-open");
}

function submitSourceRequest(form) {
  const error = form.querySelector("[data-source-form-error]");
  const description = form.elements.description.value.trim();
  const urls = form.elements.productUrls.value.trim();
  const hasRequestMaterial = Boolean(description || urls || sourceRequestFiles.length);

  if (!form.checkValidity()) {
    error.hidden = false;
    error.textContent = "Please provide a valid email, phone number, and 5-digit delivery ZIP code.";
    form.reportValidity();
    return;
  }
  if (!hasRequestMaterial) {
    error.hidden = false;
    error.textContent = "Add a description, at least one product URL, or an attachment so our team knows what to source.";
    form.querySelector('[name="description"]').focus();
    return;
  }

  const reference = `SRC-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
  document.body.classList.remove("source-wizard-open");
  sourceRequestRoot.innerHTML = `
    <section class="source-confirmation">
      <div class="source-confirmation-card">
        <span class="source-confirmation-icon"><i data-lucide="circle-check-big"></i></span>
        <p class="eyebrow">Request received</p>
        <h1>We'll take it from here.</h1>
        <p>Your ${sourceRequestQuoteFiles.size ? "quote review and sourcing request" : "sourcing request"} <strong>${reference}</strong> has been prepared for the BuySupply sourcing team. A specialist will review the details and follow up using <strong>${escapeSourceText(form.elements.email.value)}</strong>.</p>
        <div class="source-confirmation-summary">
          <span><strong>${sourceRequestQuoteFiles.size ? "Included" : sourceRequestFiles.length}</strong><small>${sourceRequestQuoteFiles.size ? "Quote review" : "Files attached"}</small></span>
          <span><strong>${urls ? urls.split(/\r?\n/).filter(Boolean).length : 0}</strong><small>Product links</small></span>
          <span><strong>${form.elements.matchPreference.value === "equivalent" ? "Flexible" : "Exact"}</strong><small>Product matching</small></span>
        </div>
        <div class="source-confirmation-actions"><a class="button primary" href="buysupply-mockup.html">Continue shopping</a><a class="button outline" href="help-me-source.html">Start another request</a></div>
        <p class="source-demo-note">Mockup confirmation. Backend transmission will be connected during implementation.</p>
      </div>
    </section>
  `;
  window.scrollTo({ top: 0, behavior: "smooth" });
  refreshIcons();
}

function addQuickOrderRow() {
  const table = document.querySelector(".quick-order-table");
  if (!table) return;

  const row = document.createElement("div");
  row.className = "quick-row";
  row.setAttribute("data-quick-row", "");
  row.innerHTML = `
    <input type="text" placeholder="Enter SKU" aria-label="New SKU">
    <input type="number" min="1" value="1" aria-label="New quantity">
    <span class="muted-text">Waiting for item lookup</span>
    <button type="button">Add</button>
  `;
  table.appendChild(row);
}

function bulkRowMarkup(id = "", qty = 1) {
  const item = findProduct(id);
  return `
    <div class="quick-row" data-bulk-add-row>
      <input type="text" value="${id}" placeholder="Enter SKU" aria-label="Bulk SKU">
      <input type="number" min="1" value="${qty}" aria-label="Bulk quantity">
      <span>${item?.name || (id ? "SKU ready to add" : "Waiting for item lookup")}</span>
      <button type="button" data-remove-bulk-row>Remove</button>
    </div>
  `;
}

function addBulkAddRow(id = "", qty = 1) {
  const table = document.querySelector("[data-bulk-add-table]");
  if (!table) return;
  table.insertAdjacentHTML("beforeend", bulkRowMarkup(id, qty));
}

function parseBulkSkuInput(value) {
  const trimmed = value.trim();
  if (!trimmed) return [];
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const looksLikeTwoColumn = lines.length > 1 || lines.some((line) => {
    const parts = line.split(/\t|,|;/).map((part) => part.trim()).filter(Boolean);
    return parts.length >= 2 && /^\d+(\.\d+)?$/.test(parts[1]);
  });

  if (!looksLikeTwoColumn) {
    return trimmed.split(/[\s,;]+/).map((sku) => ({ id: sku.trim(), qty: 1 })).filter((line) => line.id);
  }

  return lines.flatMap((line) => {
    const parts = line.split(/\t|,|;/).map((part) => part.trim()).filter(Boolean);
    if (!parts.length) return [];
    const header = parts.map((part) => part.toLowerCase()).join("|");
    if (header === "sku|qty" || header === "sku|quantity" || header === "item|qty" || header === "item|quantity") return [];
    const qty = Math.max(Number(parts[1]) || 1, 1);
    return [{ id: parts[0], qty }];
  });
}

function importBulkSkuList() {
  const input = document.querySelector("[data-bulk-sku-list]");
  const table = document.querySelector("[data-bulk-add-table]");
  if (!input || !table) return;
  const lines = parseBulkSkuInput(input.value);
  if (!lines.length) {
    showAccountToast("Paste SKUs or SKU/quantity rows first.");
    return;
  }

  table.querySelectorAll("[data-bulk-add-row]").forEach((row) => row.remove());
  lines.forEach((line) => addBulkAddRow(line.id, line.qty));
  input.value = "";
  showAccountToast(`${lines.length} SKU${lines.length === 1 ? "" : "s"} loaded into bulk add.`);
}

function setBulkAddModal(open) {
  const modal = document.querySelector("[data-bulk-add-modal]");
  if (!modal) return;
  modal.hidden = !open;
  document.body.classList.toggle("modal-open", open);
  if (open) {
    modal.querySelector('input[type="text"]')?.focus();
  }
}

function setReplacementModal(open) {
  const modal = document.querySelector("[data-replacement-modal]");
  if (!modal) return;
  modal.hidden = !open;
  document.body.style.overflow = open ? "hidden" : "";
  if (open) modal.querySelector("[data-close-replacement]")?.focus();
}

function setApprovalRejectModal(id, open) {
  let modal = document.querySelector("[data-approval-reject-modal]");
  const approval = approvalData.find((item) => item.id === id);

  if (open && !modal) {
    modal = document.createElement("section");
    modal.className = "business-modal-backdrop";
    modal.setAttribute("data-approval-reject-modal", "");
    modal.innerHTML = `
      <div class="business-modal approval-reject-modal" role="dialog" aria-modal="true" aria-labelledby="rejectApprovalTitle">
        <div class="business-modal-head">
          <div>
            <p class="eyebrow">Approval decision</p>
            <h2 id="rejectApprovalTitle">Reject Request</h2>
          </div>
          <button class="icon-button" type="button" data-close-approval-reject aria-label="Close reject approval"><i data-lucide="x"></i></button>
        </div>
        <form class="business-form" data-approval-reject-form>
          <input type="hidden" name="approvalId">
          <label>Reason<select name="reason" required><option value="">Select a reason</option><option>Missing or incorrect PO number</option><option>Wrong cost center</option><option>Over budget</option><option>Duplicate request</option><option>Need quote revision</option></select></label>
          <label>Route Back To<select name="route"><option>Requester</option><option>Location Manager</option><option>Admin Buyer</option></select></label>
          <label class="span-2">Decision Note<textarea name="note" rows="4" required placeholder="Explain what needs to change before resubmission."></textarea></label>
          <div class="business-modal-actions span-2"><button class="button ghost" type="button" data-close-approval-reject>Cancel</button><button class="button primary" type="submit">Reject Request</button></div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
  }

  if (!modal) return;
  modal.hidden = !open;
  document.body.classList.toggle("modal-open", open);
  if (open) {
    modal.querySelector('[name="approvalId"]').value = id;
    modal.querySelector("#rejectApprovalTitle").textContent = `Reject ${approval?.ref || id}`;
    modal.querySelector('[name="reason"]')?.focus();
  }
  refreshIcons();
}

function submitBulkAddRows() {
  const rows = [...document.querySelectorAll("[data-bulk-add-row]")];
  const lines = rows.map((row) => {
    const sku = row.querySelector('input[type="text"]')?.value.trim();
    const qty = Math.max(Number(row.querySelector('input[type="number"]')?.value) || 1, 1);
    return sku ? { id: sku, qty } : null;
  }).filter(Boolean);

  if (!lines.length) {
    showAccountToast("Enter at least one SKU to add.");
    return;
  }

  addItemsToCart(lines);
  setBulkAddModal(false);
  showAccountToast(`${lines.length} bulk item${lines.length === 1 ? "" : "s"} added to cart.`);
}

function renderAccountDashboard() {
  if (!dashboardRoot) return;

  const pageMap = {
    "account-dashboard.html": {
      key: "overview",
      label: "Account Overview",
      title: "My Account",
      summary: "Manage orders, quotes, purchasing lists, users, billing addresses, and downloadable resources for Palomeque Supply Group."
    },
    "account-orders.html": {
      key: "orders",
      label: "Orders",
      title: "Orders",
      summary: "Review your own orders, location orders you manage, and company-wide order history based on account role."
    },
    "account-approvals.html": {
      key: "approvals",
      label: "Approvals",
      title: "Approvals",
      summary: "Approve orders, quotes, address requests, and user access that require manager review."
    },
    "account-notifications.html": {
      key: "notifications",
      label: "Notifications",
      title: "Notifications",
      summary: "Review approval alerts, quote updates, invoice reminders, shipment notices, and account messages."
    },
    "account-notification-settings.html": {
      key: "notification-settings",
      label: "Notification Settings",
      title: "Notification Settings",
      summary: "Control inbox alerts, sent request updates, approval routing messages, and account activity notifications."
    },
    "account-budgets.html": {
      key: "budgets",
      label: "Budgets",
      title: "Budgets",
      summary: "Track location spend, department budgets, buyer limits, pending approvals, and cost center controls."
    },
    "account-business-settings.html": {
      key: "business-settings",
      label: "Business Settings",
      title: "Business Settings",
      summary: "Configure approval rules, PO requirements, checkout controls, invoice delivery, tax settings, and address governance."
    },
    "account-downloads.html": {
      key: "downloads",
      label: "My Downloadable Products",
      title: "My Downloadable Products",
      summary: "Access purchased digital catalog files, safety sheets, spec sheets, and downloadable resources."
    },
    "account-wishlist.html": {
      key: "lists",
      label: "My Wish List",
      title: "My Wish List",
      summary: "Keep frequently sourced products organized for repeat purchasing and quote planning."
    },
    "account-saved-lists.html": {
      key: "saved-lists",
      label: "Saved Lists",
      title: "Saved Lists",
      summary: "Build shared purchasing lists, reorder routine supplies, and control approval rules by department."
    },
    "account-address-book.html": {
      key: "addresses",
      label: "Address Book",
      title: "Address Book",
      summary: "Manage billing, shipping, dock, and branch delivery destinations for your business account."
    },
    "account-address-approvals.html": {
      key: "address-approvals",
      label: "Address Approvals",
      title: "Address Approvals",
      summary: "Review new shipping locations submitted by purchase associates before they can be used at checkout."
    },
    "account-information.html": {
      key: "information",
      label: "Account Information",
      title: "Account Information",
      summary: "Manage company contacts, buyer roles, notification preferences, and account access."
    },
    "account-users.html": {
      key: "users",
      label: "Users & Roles",
      title: "Users & Roles",
      summary: "Invite buyers, assign roles, set purchase limits, and control approval routing."
    },
    "account-payment-methods.html": {
      key: "payments",
      label: "Stored Payment Methods",
      title: "Stored Payment Methods",
      summary: "Review net terms, invoice settings, tax-exempt status, and stored payment methods."
    },
    "account-invoices.html": {
      key: "invoices",
      label: "Invoices",
      title: "Invoices",
      summary: "Review balances, print invoices, download payment copies, and track open billing items."
    },
    "account-returns.html": {
      key: "returns",
      label: "Returns",
      title: "Returns & RMAs",
      summary: "Start a return, follow RMA status, print labels, and keep return history with your account."
    },
    "account-reviews.html": {
      key: "reviews",
      label: "My Product Reviews",
      title: "My Product Reviews",
      summary: "View submitted product reviews and save notes for items your team buys often."
    },
    "account-newsletter.html": {
      key: "newsletter",
      label: "Newsletter Subscriptions",
      title: "Newsletter Subscriptions",
      summary: "Control discount emails, reorder reminders, catalog updates, and quote notifications."
    },
    "account-quotes.html": {
      key: "quotes",
      label: "My Quotes",
      title: "My Quotes",
      summary: "Review open quotes, request bulk pricing, and continue quote drafts."
    }
  };

  const accountNav = [
    ["overview", "layout-dashboard", "Account Overview", "account-dashboard.html"],
    ["orders", "package-check", "Orders", "account-orders.html"],
    ["approvals", "check-check", "Approvals", "account-approvals.html"],
    ["notifications", "bell", "Notifications", "account-notifications.html"],
    ["notification-settings", "sliders-horizontal", "Notification Settings", "account-notification-settings.html"],
    ["budgets", "chart-no-axes-column-increasing", "Budgets", "account-budgets.html"],
    ["business-settings", "settings", "Business Settings", "account-business-settings.html"],
    ["downloads", "download", "My Downloadable Products", "account-downloads.html"],
    ["lists", "heart", "My Wish List", "account-wishlist.html"],
    ["saved-lists", "list-checks", "Saved Lists", "account-saved-lists.html"],
    ["addresses", "map-pin", "Address Book", "account-address-book.html"],
    ["address-approvals", "map-pin-check", "Address Approvals", "account-address-approvals.html"],
    ["users", "users-round", "Users & Roles", "account-users.html"],
    ["information", "user-cog", "Account Information", "account-information.html"],
    ["payments", "credit-card", "Stored Payment Methods", "account-payment-methods.html"],
    ["invoices", "receipt-text", "Invoices", "account-invoices.html"],
    ["returns", "undo-2", "Returns & RMAs", "account-returns.html"],
    ["reviews", "star", "My Product Reviews", "account-reviews.html"],
    ["newsletter", "mail", "Newsletter Subscriptions", "account-newsletter.html"],
    ["quotes", "file-text", "My Quotes", "account-quotes.html"]
  ];

  const currentFile = window.location.pathname.split("/").pop() || "account-dashboard.html";
  const currentPage = pageMap[currentFile] || pageMap["account-dashboard.html"];
  document.title = `${currentPage.title} | BuySupply.com Mockup`;
  const storedRole = localStorage.getItem("buysupply-v3-account-role");
  const currentRoleKey = accountRoleData[storedRole] ? storedRole : "admin";
  const currentRole = accountRoleData[currentRoleKey];
  const currentOrderScope = currentRoleKey === "admin" ? "company" : currentRoleKey === "location-manager" ? "location" : "mine";
  const canViewCurrentPage = canAccessAccountPage(currentRoleKey, currentPage.key);
  const visibleAccountNav = accountNav.filter(([key]) => canAccessAccountPage(currentRoleKey, key));
  const accountApprovals = getAccountApprovals();
  const accountNotifications = getAccountNotifications();
  const inboxNotifications = accountNotifications.filter((item) => item.section === "inbox");
  const sentRequestNotifications = accountNotifications.filter((item) => item.section === "sent");
  const activityNotifications = accountNotifications.filter((item) => item.section === "activity");
  const unreadNotifications = inboxNotifications.filter((item) => item.status === "Unread");
  const notificationPreferencesState = loadNotificationPreferences();

  const accountRolePreview = `
    <div class="account-role-panel account-role-panel-compact" data-account-role-panel>
      <label for="accountRoleSwitch"><span class="eyebrow">Viewing As</span>Demo Role</label>
      <select id="accountRoleSwitch" data-role-switch>
        ${Object.entries(accountRoleData).map(([key, role]) => `<option value="${key}" ${key === currentRoleKey ? "selected" : ""}>${role.label}</option>`).join("")}
      </select>
      <span><small>${currentRole.user} | ${currentRole.orderScope} | ${currentRole.approvalLimit} limit</small></span>
    </div>
  `;

  const statusGrid = `
    <section class="account-status-grid" aria-label="Account summary">
      <article><span>Account Status</span><strong>Approved</strong><small>Net 30 terms enabled</small></article>
      <article><span>Open Orders</span><strong>4</strong><small>2 shipping this week</small></article>
      <article><span>Saved Lists</span><strong>8</strong><small>Fleet, office, janitorial</small></article>
      <article><span>Tax Exempt</span><strong>Pending</strong><small>Document review needed</small></article>
      <article><span>Preview Role</span><strong>${currentRole.label}</strong><small>${currentRole.orderScope}</small></article>
    </section>
  `;

  const orderTable = `
    <div class="account-order-table">
      <div class="table-head"><span>Order</span><span>Date</span><span>Status</span><span>Total</span></div>
      <a href="order-detail.html?order=BS-10482"><strong>#BS-10482</strong><span>Jun 18, 2026</span><span class="status-pill processing">Processing</span><span>$1,248.70</span></a>
      <a href="order-detail.html?order=BS-10431"><strong>#BS-10431</strong><span>Jun 04, 2026</span><span class="status-pill delivered">Delivered</span><span>$428.15</span></a>
      <a href="order-detail.html?order=BS-10388"><strong>#BS-10388</strong><span>May 22, 2026</span><span class="status-pill shipped">Shipped</span><span>$2,109.44</span></a>
    </div>
  `;

  const orderHistory = [
    { id: "BS-10501", date: "Jun 25, 2026", status: "Processing", statusClass: "processing", total: 994.91, buyer: "Luis Palomeque", location: "Miami Operations", source: "Checkout", visibility: ["mine", "location", "company"] },
    { id: "BS-10482", date: "Jun 18, 2026", status: "Processing", statusClass: "processing", total: 1248.70, buyer: "Purchasing Team", location: "Miami Operations", source: "Approved from APR-10482", visibility: ["location", "company"] },
    { id: "BS-10431", date: "Jun 04, 2026", status: "Delivered", statusClass: "delivered", total: 428.15, buyer: "Purchasing Team", location: "Miami Operations", source: "Office restock", visibility: ["location", "company"] },
    { id: "BS-10388", date: "May 22, 2026", status: "Shipped", statusClass: "shipped", total: 2109.44, buyer: "Operations Manager", location: "Miami Operations", source: "Tool crib reorder", visibility: ["location", "company"] },
    { id: "BS-10276", date: "Apr 30, 2026", status: "Delivered", statusClass: "delivered", total: 782.60, buyer: "North Branch Buyer", location: "North Branch", source: "Facilities reorder", visibility: ["company"] }
  ];

  const scopedOrderTable = (scope) => `
    <div class="account-order-table account-order-table-rich">
      <div class="table-head"><span>Order</span><span>Buyer / Location</span><span>Status</span><span>Total</span></div>
      ${orderHistory.filter((order) => order.visibility.includes(scope)).map((order) => `
        <a href="order-detail.html?order=${order.id}">
          <strong>#${order.id}<small>${order.date} | ${order.source}</small></strong>
          <span>${order.buyer}<small>${order.location}</small></span>
          <span class="status-pill ${order.statusClass}">${order.status}</span>
          <span>${money(order.total)}</span>
        </a>
      `).join("")}
    </div>
  `;

  const savedLists = `
    <div class="saved-list-grid account-list-grid">
      <a href="search-results.html?q=fleet"><i data-lucide="truck"></i><strong>Fleet Maintenance</strong><span>24 items</span></a>
      <a href="search-results.html?q=tools"><i data-lucide="wrench"></i><strong>Tool Crib</strong><span>18 items</span></a>
      <a href="search-results.html?q=cleaning"><i data-lucide="spray-can"></i><strong>Janitorial</strong><span>31 items</span></a>
    </div>
  `;

  const quotes = `
    <div class="quote-list">
      <a href="quote-detail.html?quote=Q-8821"><strong>Quote #Q-8821</strong><small>Warehouse shelving package | Waiting for approval | $4,820.40</small></a>
      <a href="quote-detail.html?quote=Q-8759"><strong>Quote #Q-8759</strong><small>Fleet safety restock | Expires in 7 days | $1,384.25</small></a>
      <a href="quote-detail.html?quote=Q-DRAFT"><strong>Quote draft</strong><small>Janitorial annual supply review | Saved yesterday | Draft</small></a>
    </div>
  `;

  const invoices = `
    <div class="account-order-table account-invoice-table">
      <div class="table-head"><span>Invoice</span><span>Order</span><span>Status</span><span>Balance</span></div>
      ${invoiceData.map((invoice) => `
        <a href="invoice-detail.html?invoice=${invoice.id}">
          <strong>${invoice.id}</strong>
          <span>${invoice.order} | Due ${invoice.due}</span>
          <span class="status-pill ${invoice.status === "Paid" ? "delivered" : "processing"}">${invoice.status}</span>
          <span>${money(invoice.balance)}</span>
        </a>
      `).join("")}
    </div>
  `;

  const returns = `
    <div class="account-order-table account-return-table">
      <div class="table-head"><span>RMA</span><span>Order</span><span>Status</span><span>Resolution</span></div>
      ${returnData.map((rma) => `
        <a href="return-detail.html?rma=${rma.id}">
          <strong>${rma.id}</strong>
          <span>${rma.order} | ${rma.item}</span>
          <span class="status-pill ${rma.status === "Approved" ? "delivered" : "processing"}">${rma.status}</span>
          <span>${rma.resolution}</span>
        </a>
      `).join("")}
    </div>
  `;

  const approvals = `
    <div class="account-order-table account-approval-table">
      <div class="table-head"><span>Request</span><span>Submitted By</span><span>Status</span><span>Actions</span></div>
      ${accountApprovals.map((approval) => `
        <div data-approval-card="${approval.id}">
          <strong>${approval.ref}<small>${approval.id} | ${approval.type} | ${money(approval.amount)} | ${approval.age}</small></strong>
          <span>${approval.requester}<small>${approval.reason}</small><small>Route: ${approval.route}</small></span>
          <span class="status-pill ${approvalStatusClass(approval.status)}">${approval.status}</span>
          <span class="row-actions">
            <a href="approval-detail.html?approval=${approval.id}">Review</a>
            <a href="${approvalTargetLink(approval)}">${approvalTargetLabel(approval)}</a>
            ${["Pending Approval", "Needs Review"].includes(approval.status) ? `<button type="button" data-approve-request="${approval.id}">Approve</button><button type="button" data-reject-request="${approval.id}">Reject</button>` : `<button type="button" data-account-toast="${approval.id} decision already recorded.">Decision Logged</button>`}
          </span>
        </div>
      `).join("")}
    </div>
  `;

  const approvalHistory = `
    <div class="account-order-table account-approval-history-table">
      <div class="table-head"><span>Request</span><span>Reviewed By</span><span>Status</span><span>Decision</span></div>
      ${approvalHistoryData.map((approval) => `
        <div>
          <strong>${approval.ref}<small>${approval.type} | ${approval.amount ? money(approval.amount) : approval.id}</small></strong>
          <span>${approval.approver}<small>Requested by ${approval.requester}</small></span>
          <span class="status-pill ${approval.status === "Approved" ? "delivered" : "processing"}">${approval.status}</span>
          <span>${approval.decided}<small>${approval.note}</small></span>
        </div>
      `).join("")}
    </div>
  `;

  const notifications = `
    <div class="notification-toolbar">
      <span><strong>${unreadNotifications.length}</strong> inbox unread <small>${sentRequestNotifications.length} sent requests | ${activityNotifications.length} activity entries</small></span>
      <div>
        <button type="button" class="active" data-notification-tab="inbox">Inbox</button>
        <button type="button" data-notification-tab="sent">Sent Requests</button>
        <button type="button" data-notification-tab="activity">Activity Log</button>
      </div>
    </div>
    <div class="notification-list" data-notification-section="inbox">
      ${accountNotifications.map((item) => `
        <article class="notification-card ${item.status === "Unread" && item.section === "inbox" ? "unread" : ""}" data-notification="${item.id}" data-notification-type="${item.type}" data-notification-status="${item.status}" data-notification-section="${item.section}" ${item.section !== "inbox" ? "hidden" : ""}>
          <i data-lucide="${notificationIcon(item)}"></i>
          <span>
            <strong><em class="notification-direction ${item.section}">${notificationSectionLabel(item.section)}</em>${item.title}</strong>
            <small>${item.detail}</small>
            <small>${item.type} | ${item.status} | From ${item.from} to ${item.to} | ${item.time}${item.readAt ? ` | Read ${item.readAt}` : ""}</small>
          </span>
          <div class="row-actions">
            ${notificationActions(item)}
          </div>
        </article>
      `).join("") || `<div class="account-empty-state"><i data-lucide="bell-off"></i><strong>No active notifications</strong><span>Archived or completed notifications will no longer appear in this inbox.</span></div>`}
    </div>
  `;

  const notificationPreferences = `
    <form class="account-preference-list" data-notification-preferences-form>
      <label><input type="checkbox" name="approvals" ${notificationPreferencesState.approvals ? "checked" : ""}> Email me when an order needs approval</label>
      <label><input type="checkbox" name="addresses" ${notificationPreferencesState.addresses ? "checked" : ""}> Show address approval requests in the account center</label>
      <label><input type="checkbox" name="quotes" ${notificationPreferencesState.quotes ? "checked" : ""}> Send quote-ready alerts to buyer and approver</label>
      <label><input type="checkbox" name="invoices" ${notificationPreferencesState.invoices ? "checked" : ""}> Text admins for invoices due within 3 days</label>
      <label><input type="checkbox" name="decisions" ${notificationPreferencesState.decisions ? "checked" : ""}> Notify requester when an approval is approved or rejected</label>
      <button class="button primary" type="submit">Save Notification Preferences</button>
    </form>
  `;

  const budgetOverview = `
    <div class="budget-card-grid">
      ${budgetData.map((budget) => {
        const used = Math.min(Math.round(((budget.spent + budget.pending) / budget.monthly) * 100), 100);
        const remaining = budget.monthly - budget.spent - budget.pending;
        return `
          <article class="budget-card">
            <div>
              <span><strong>${budget.name}</strong><small>${budget.code} | Owner: ${budget.owner}</small></span>
              <strong>${used}%</strong>
            </div>
            <div class="budget-meter"><span style="width: ${used}%"></span></div>
            <div class="budget-card-stats">
              <span><small>Monthly Budget</small><strong>${money(budget.monthly)}</strong></span>
              <span><small>Spent</small><strong>${money(budget.spent)}</strong></span>
              <span><small>Pending</small><strong>${money(budget.pending)}</strong></span>
              <span><small>Remaining</small><strong>${money(remaining)}</strong></span>
            </div>
          </article>
        `;
      }).join("")}
    </div>
  `;

  const buyerLimits = `
    <div class="account-order-table account-users-table">
      <div class="table-head"><span>User</span><span>Role</span><span>Limit</span><span>Routing</span></div>
      ${accountUsers.map((user) => `
        <div>
          <strong>${user.name}<small>${user.email}</small></strong>
          <span>${user.role}</span>
          <span>${user.limit}</span>
          <span>${user.role === "Admin" ? "No approval required" : user.role === "Location Manager" ? "Escalates above $3,000" : "Manager approval above limit"}</span>
        </div>
      `).join("")}
    </div>
  `;

  const budgetRules = `
    <form class="business-form" data-budget-form>
      <label>Default Cost Center<select name="costCenter"><option>CC-FLEET Fleet Maintenance</option><option>CC-FAC Facilities</option><option>CC-OFFICE Office Supplies</option></select></label>
      <label>Monthly Review Day<select name="reviewDay"><option>1st business day</option><option>15th of the month</option><option>Last business day</option></select></label>
      <label>Over-Budget Behavior<select name="overBudget"><option>Require approval</option><option>Block checkout</option><option>Warn buyer only</option></select></label>
      <label>Approver<select name="approver"><option>Operations Manager</option><option>Luis Palomeque</option></select></label>
      <label class="span-2">Budget Notes<textarea rows="3">Fleet and facilities orders route by cost center. Office supply orders under buyer limit can checkout without approval.</textarea></label>
      <button class="button primary" type="submit">Save Budget Controls</button>
    </form>
  `;

  const adminSettings = `
    <form class="business-form" data-business-settings-form>
      <label>Purchase Order<select name="poRequired"><option>Required for all orders</option><option>Required above $500</option><option>Optional</option></select></label>
      <label>Approval Routing<select name="approvalRouting"><option>By buyer limit and cost center</option><option>By location only</option><option>Admin approval for all orders</option></select></label>
      <label>Address Governance<select name="addressRule"><option>Associates submit for approval</option><option>Managers can approve assigned locations</option><option>Admin only</option></select></label>
      <label>Quote Conversion<select name="quoteRule"><option>Require buyer acceptance before checkout</option><option>Allow approver conversion</option><option>Admin conversion only</option></select></label>
      <label>Invoice Delivery<select name="invoiceDelivery"><option>Email AP and portal copy</option><option>Portal copy only</option><option>Email requester and AP</option></select></label>
      <label>Tax Status<select name="taxStatus"><option>Tax certificate review pending</option><option>Tax exempt approved</option><option>Taxable account</option></select></label>
      <label class="span-2">Admin Notes<textarea rows="3">Keep PO required, route new ship-to addresses to managers, and notify admins when approvals are older than 48 hours.</textarea></label>
      <button class="button primary" type="submit">Save Business Settings</button>
    </form>
  `;

  const approvalRuleMatrix = `
    <div class="account-detail-grid">
      <span><strong>Purchase Associate</strong><small>Checkout allowed under $750. New addresses and over-limit carts require approval.</small></span>
      <span><strong>Location Manager</strong><small>Approves Miami Operations orders up to $3,000 and assigned ship-to locations.</small></span>
      <span><strong>Admin</strong><small>Can approve all orders, users, addresses, budgets, payment settings, and tax documents.</small></span>
      <span><strong>Escalation</strong><small>Approval requests older than 48 hours notify the admin and remain visible in the queue.</small></span>
    </div>
  `;

  const addressApprovals = `
    <div class="approval-card-list">
      ${addressApprovalData.map((item) => `
        <article class="address-approval-card ${item.status === "Approved" ? "approved" : "pending"}" data-address-approval="${item.id}">
          <i data-lucide="${item.status === "Approved" ? "check-circle-2" : "clock-3"}"></i>
          <span><strong>${item.location}</strong><small>${item.address}</small><small>Requested by ${item.requestedBy}. ${item.notes}</small></span>
          <div class="row-actions">
            <button type="button" data-approve-address="${item.id}">Approve</button>
            <button type="button" data-reject-address="${item.id}">Reject</button>
          </div>
        </article>
      `).join("")}
    </div>
  `;

  const addressApprovalHistory = `
    <div class="approval-card-list approval-history-list">
      ${addressApprovalHistoryData.map((item) => `
        <article class="address-approval-card ${item.status === "Approved" ? "approved" : "pending"}">
          <i data-lucide="${item.status === "Approved" ? "check-circle-2" : "ban"}"></i>
          <span><strong>${item.location}</strong><small>${item.status} by ${item.reviewedBy} on ${item.date}</small><small>Requested by ${item.requestedBy}. ${item.notes}</small></span>
        </article>
      `).join("")}
    </div>
  `;

  const roleCapabilityGrid = `
    <div class="account-detail-grid">
      <span><strong>Order Scope</strong><small>${currentRole.orderScope}</small></span>
      <span><strong>Approval Limit</strong><small>${currentRole.approvalLimit}</small></span>
      <span><strong>Address Rule</strong><small>${currentRole.addressRule}</small></span>
      <span><strong>Current User</strong><small>${currentRole.user}</small></span>
    </div>
  `;

  const usersTable = `
    <div class="account-order-table account-users-table">
      <div class="table-head"><span>User</span><span>Role</span><span>Status</span><span>Limit</span></div>
      ${accountUsers.map((user) => `
        <div data-user-row="${user.id}">
          <strong>${user.name}<small>${user.email}</small></strong>
          <span>${user.role}</span>
          <span class="status-pill ${user.status === "Active" ? "delivered" : "processing"}">${user.status}</span>
          <span>${user.limit}</span>
        </div>
      `).join("")}
    </div>
  `;

  const savedListManager = `
    <div class="business-list-manager">
      ${savedListData.map((list) => `
        <article>
          <div>
            <i data-lucide="${list.id === "fleet" ? "truck" : list.id === "tool-crib" ? "wrench" : "spray-can"}"></i>
            <span><strong>${list.name}</strong><small>${list.items.length} contract-ready items | Owner: ${list.owner}</small></span>
          </div>
          <p>${list.cadence} reorder cadence. ${list.approval}.</p>
          <div class="list-product-strip">
            ${list.items.map((id) => {
              const item = findProduct(id) || { name: id, id };
              return `<span>${item.name}<small>${id}</small></span>`;
            }).join("")}
          </div>
          <div class="business-row-actions">
            <button class="button primary small" type="button" data-add-saved-list="${list.id}"><i data-lucide="shopping-cart"></i>Add List to Cart</button>
            <button class="button ghost small" type="button" data-account-toast="${list.name} sharing settings opened."><i data-lucide="users"></i>Share</button>
          </div>
        </article>
      `).join("")}
    </div>
  `;

  const addressBook = `
    <div class="address-stack">
      <span><strong>Billing</strong><small>Palomeque Supply Group, 1200 Commerce Way, Miami, FL 33101</small></span>
      <span><strong>Main Shipping</strong><small>Main warehouse dock, Miami operations center</small></span>
      <span><strong>Branch Delivery</strong><small>North service counter, attention Purchasing Team</small></span>
    </div>
  `;

  const users = `
    <div class="user-list">
      <span><strong>Luis Palomeque</strong><small>Admin Buyer</small></span>
      <span><strong>Purchasing Team</strong><small>Buyer</small></span>
      <span><strong>Operations Manager</strong><small>Approver</small></span>
    </div>
  `;

  const payments = `
    <div class="approval-list">
      <span><i data-lucide="landmark"></i> Net 30 terms active</span>
      <span><i data-lucide="receipt-text"></i> 1 invoice ready for download</span>
      <span><i data-lucide="shield-check"></i> Tax certificate review pending</span>
      <span><i data-lucide="credit-card"></i> Visa ending in 2345 available for card purchases</span>
    </div>
  `;

  const newsletterBlock = `
    <section class="account-newsletter" id="newsletter">
      <div>
        <h2>Everything you need, hassle-free.</h2>
        <p>Exclusive discounts, reorder reminders, and quote updates for approved business buyers.</p>
      </div>
      <form>
        <label for="account-newsletter-email">Sign Up For Exclusive Discounts</label>
        <div>
          <input id="account-newsletter-email" type="email" placeholder="Your Email">
          <button class="button primary" type="submit">Submit</button>
        </div>
      </form>
    </section>
  `;

  const panel = (eyebrow, title, body, action = "") => `
    <article class="account-panel ${currentPage.key === "overview" ? "" : "account-wide"}">
      <div class="account-panel-head">
        <div><p class="eyebrow">${eyebrow}</p><h2>${title}</h2></div>
        ${action}
      </div>
      ${body}
    </article>
  `;

  const restrictedAccess = `
    ${statusGrid}
    <section class="account-main-grid">
      ${panel("Access Limited", `${currentRole.label} View`, `
        <div class="account-empty-state">
          <i data-lucide="lock-keyhole"></i>
          <strong>This section is not available for ${currentRole.label}</strong>
          <span>${currentRole.label}s can use the pages shown in the account menu. Admins can change role permissions in Business Settings.</span>
          <a class="button primary" href="account-dashboard.html">Back to Account Overview</a>
        </div>
      `, currentRoleKey === "admin" ? `<a href="account-business-settings.html">Business Settings</a>` : "")}
      ${panel("Allowed Access", "Available For This Role", `
        <div class="account-detail-grid">
          <span><strong>Order Access</strong><small>${currentRole.orderScope}</small></span>
          <span><strong>Approval Limit</strong><small>${currentRole.approvalLimit}</small></span>
          <span><strong>Address Access</strong><small>${currentRole.addressRule}</small></span>
          <span><strong>Profile Context</strong><small>${currentRole.sees}</small></span>
        </div>
      `)}
    </section>
  `;

  const orderTabs = [
    { key: "mine", label: "My Orders", eyebrow: "Orders", title: "Orders I Placed", body: scopedOrderTable("mine"), action: `<a href="cart.html">Start New Order</a>` },
    ...(currentRoleKey !== "associate" ? [{ key: "location", label: "Location Orders", eyebrow: "Location Manager", title: "Miami Operations Orders", body: scopedOrderTable("location"), action: `<a href="account-approvals.html">Review Approvals</a>` }] : []),
    ...(currentRoleKey === "admin" ? [{ key: "company", label: "Company Orders", eyebrow: "Admin", title: "All Company Orders", body: scopedOrderTable("company"), action: `<a href="account-users.html">Manage Roles</a>` }] : []),
    ...(currentRoleKey !== "associate" ? [{ key: "approvals", label: "Approvals", eyebrow: "Approvals", title: "Pending Requests That Become Orders", body: approvals, action: `<a href="account-approvals.html">Full Approval Queue</a>` }] : []),
    { key: "history", label: "History", eyebrow: "Audit", title: "Approval History", body: approvalHistory, action: `<a href="account-approvals.html">Approval Center</a>` },
    { key: "visibility", label: "Visibility", eyebrow: "Permissions", title: "Who Can See Which Orders?", body: `
      <div class="account-detail-grid">
        <span><strong>Purchase Associate</strong><small>Sees only orders they placed.</small></span>
        <span><strong>Location Manager</strong><small>Sees their own orders plus all orders for locations they manage.</small></span>
        <span><strong>Admin</strong><small>Sees every company order across all locations.</small></span>
        <span><strong>Approved Requests</strong><small>Approved order requests become orders and appear in the appropriate order scope.</small></span>
      </div>
    ` }
  ];

  const ordersWorkspace = `
    <section class="account-orders-workspace">
      <div class="account-tabbar" role="tablist" aria-label="Orders sections">
        ${orderTabs.map((tab, index) => `<button type="button" class="${index === 0 ? "active" : ""}" data-account-tab="${tab.key}" role="tab" aria-selected="${index === 0 ? "true" : "false"}">${tab.label}</button>`).join("")}
      </div>
      <div class="account-tab-panels">
        ${orderTabs.map((tab, index) => `
          <div class="account-tab-panel" data-account-tab-panel="${tab.key}" ${index === 0 ? "" : "hidden"}>
            ${panel(tab.eyebrow, tab.title, tab.body, tab.action || "")}
          </div>
        `).join("")}
      </div>
    </section>
  `;

  const pageContent = {
    overview: `
      ${statusGrid}
      <section class="account-main-grid">
        ${panel("Orders", "Recent Orders", orderTable, `<a href="account-orders.html">View All Orders</a>`)}
        ${panel("Purchasing", "Saved Lists", savedLists, `<a href="account-wishlist.html">Manage Lists</a>`)}
        ${panel("Quotes", "My Quotes", quotes, `<a href="account-quotes.html">View Quotes</a>`)}
        ${panel("Company", "Address Book", addressBook, `<a href="account-address-book.html">Edit</a>`)}
        ${panel("Users", "Account Users", users, `<a href="account-information.html">Manage Users</a>`)}
        ${panel("Billing", "Payment Methods", payments, `<a href="account-payment-methods.html">Review</a>`)}
        ${panel("Alerts", "Notifications", notifications, `<a href="account-notifications.html">View All</a>`)}
        ${panel("Controls", "Budget Snapshot", budgetOverview, `<a href="account-budgets.html">Manage Budgets</a>`)}
      </section>
    `,
    orders: `
      ${statusGrid}
      ${ordersWorkspace}
    `,
    approvals: `
      ${statusGrid}
      <section class="account-main-grid">
        ${panel("Current View", `${currentRole.label} Approval Access`, roleCapabilityGrid)}
        ${panel("Approval Queue", "Orders, Quotes, and Access Requests", approvals, `<button class="button primary small" type="button" data-account-toast="Approval rules opened."><i data-lucide="settings"></i>Rules</button>`)}
        ${panel("Audit", "Approval History", approvalHistory, `<button class="button ghost small" type="button" data-account-toast="Approval history exported."><i data-lucide="download"></i>Export</button>`)}
        ${panel("Policy", "Approval Rules", `
          <div class="account-detail-grid">
            <span><strong>Purchase Associates</strong><small>Require approval above $750 or for new ship-to addresses.</small></span>
            <span><strong>Location Managers</strong><small>Can approve orders up to $3,000 and addresses for their location.</small></span>
            <span><strong>Admins</strong><small>Can approve all orders, users, addresses, and payment settings.</small></span>
            <span><strong>Escalation</strong><small>Requests older than 48 hours notify Admin Buyer.</small></span>
          </div>
        `)}
      </section>
    `,
    notifications: `
      ${statusGrid}
      <section class="account-main-grid">
        ${panel("Activity", "Activity Center", notifications, `<a href="account-notification-settings.html">Notification Settings</a>`)}
      </section>
    `,
    "notification-settings": `
      ${statusGrid}
      <section class="account-main-grid">
        ${panel("Preferences", "Notification Preferences", notificationPreferences)}
        ${panel("Routing", "Who Gets Notified?", `
          <div class="account-detail-grid">
            <span><strong>Requester</strong><small>Gets approval, rejection, quote, and shipment messages for their own work.</small></span>
            <span><strong>Location Manager</strong><small>Gets order and address approvals for assigned locations.</small></span>
            <span><strong>Admin</strong><small>Gets escalations, billing, tax, user, and overdue approval messages.</small></span>
            <span><strong>AP Contact</strong><small>Gets invoices, statements, credits, and payment confirmations.</small></span>
          </div>
        `)}
        ${panel("Activity Center", "Display Rules", `
          <div class="account-detail-grid">
            <span><strong>Inbox</strong><small>Received items that need action can be marked read or archived.</small></span>
            <span><strong>Sent Requests</strong><small>Submitted approvals, addresses, quotes, and returns show status, follow-up, and cancel actions.</small></span>
            <span><strong>Activity Log</strong><small>Completed system history is retained for audit and export.</small></span>
            <span><strong>Retention</strong><small>Archived inbox items stay out of the active Activity Center.</small></span>
          </div>
        `)}
      </section>
    `,
    budgets: `
      ${statusGrid}
      <section class="account-main-grid">
        ${panel("Spend", "Budget Overview", budgetOverview, `<button class="button ghost small" type="button" data-account-toast="Budget report exported."><i data-lucide="download"></i>Export</button>`)}
        ${panel("Limits", "Buyer Limits", buyerLimits, `<a href="account-users.html">Edit Users</a>`)}
        ${panel("Controls", "Budget Rules", budgetRules)}
        ${panel("Triggers", "Why Orders Need Approval", `
          <div class="account-detail-grid">
            <span><strong>Above Buyer Limit</strong><small>APR-10482 is pending because $1,248.70 exceeds the $750 associate limit.</small></span>
            <span><strong>Over Department Budget</strong><small>Q-8821 pushes Facilities past its monthly budget and requires admin review.</small></span>
            <span><strong>New Cost Center</strong><small>New cost centers require admin approval before they appear at checkout.</small></span>
            <span><strong>Missing PO</strong><small>Orders cannot be placed until a PO number is provided.</small></span>
          </div>
        `)}
      </section>
    `,
    "business-settings": `
      ${statusGrid}
      <section class="account-main-grid">
        ${panel("Admin", "Business Settings", adminSettings)}
        ${panel("Approval Matrix", "Rules By Role", approvalRuleMatrix, `<a href="account-approvals.html">Review Queue</a>`)}
        ${panel("Checkout", "Required Checkout Controls", `
          <div class="account-setting-list">
            <span><strong>PO Number</strong><small>Required before Place Order is enabled.</small></span>
            <span><strong>Cost Center</strong><small>Defaults by saved list or department and can trigger approval.</small></span>
            <span><strong>Ship-To Address</strong><small>Associates submit new addresses for approval.</small></span>
            <span><strong>Payment Terms</strong><small>Net 30 enabled; card purchases allowed by admin setting.</small></span>
          </div>
        `)}
        ${panel("Documents", "Account Documents", `
          <div class="account-detail-grid">
            <span><strong>Tax Certificate</strong><small>Review pending | Uploaded June 10, 2026</small></span>
            <span><strong>W-9</strong><small>Available in portal for approved account buyers.</small></span>
            <span><strong>Statements</strong><small>Monthly statements sent to AP and stored in invoice center.</small></span>
            <span><strong>Audit Export</strong><small>Approvals, budget changes, and address changes can be exported.</small></span>
          </div>
        `, `<button class="button ghost small" type="button" data-account-toast="Account document packet prepared."><i data-lucide="download"></i>Download Packet</button>`)}
      </section>
    `,
    downloads: `
      <section class="account-main-grid">${panel("Downloads", "Available Downloads", `
        <div class="account-empty-state"><i data-lucide="download-cloud"></i><strong>No downloadable products yet</strong><span>Purchased digital catalogs, spec sheets, and safety documents will appear here.</span></div>
      `)}</section>
    `,
    lists: `
      <section class="account-main-grid">
        ${panel("Purchasing", "Wish List & Saved Purchasing Lists", savedLists, `<a href="account-saved-lists.html">Open Saved Lists</a>`)}
        ${panel("Rules", "List Sharing & Reorder Rules", `
          <div class="account-setting-list">
            <span><strong>Fleet Maintenance</strong><small>Shared with Operations Manager | Approval required above $1,500</small></span>
            <span><strong>Tool Crib</strong><small>Shared with Purchasing Team | Monthly reorder reminder enabled</small></span>
            <span><strong>Janitorial</strong><small>Private list | Contract item substitution allowed</small></span>
          </div>
        `, `<button class="button primary small" type="button" data-account-toast="Purchasing list rules saved.">Save Rules</button>`)}
      </section>
    `,
    "saved-lists": `
      <section class="account-main-grid">
        ${panel("Procurement", "Shared Saved Lists", savedListManager, `<button class="button primary small" type="button" data-account-toast="New saved list draft created."><i data-lucide="plus"></i>New List</button>`)}
        ${panel("Governance", "List Controls", `
          <div class="account-detail-grid">
            <span><strong>Approval Routing</strong><small>Lists can require manager approval by dollar amount.</small></span>
            <span><strong>Substitutions</strong><small>Approved equivalents are allowed for contract items.</small></span>
            <span><strong>Budget Codes</strong><small>Fleet, facilities, and office lists map to separate PO codes.</small></span>
            <span><strong>CSV Export</strong><small>Purchasing can export each list for internal review.</small></span>
          </div>
        `, `<button class="button primary small" type="button" data-account-toast="Saved list control settings saved.">Save Controls</button>`)}
      </section>
    `,
    addresses: `
      <section class="account-main-grid">
        ${panel("Company", "Address Book", addressBook, `<button class="button primary small" type="button" data-account-toast="New address draft started."><i data-lucide="plus"></i>Add Address</button>`)}
        ${panel("Delivery", "Receiving Preferences", `
          <div class="account-setting-list">
            <span><strong>Dock Hours</strong><small>Monday-Friday, 7:00 AM - 3:30 PM</small></span>
            <span><strong>Liftgate</strong><small>Required for branch deliveries</small></span>
            <span><strong>Contact Before Delivery</strong><small>Call Luis Palomeque at 646.213.2345</small></span>
          </div>
        `, `<button class="button primary small" type="button" data-account-toast="Receiving preferences saved.">Save Preferences</button>`)}
      </section>
    `,
    "address-approvals": `
      <section class="account-main-grid">
        ${panel("Current View", `${currentRole.label} Address Access`, roleCapabilityGrid)}
        ${panel("Ship-To Governance", "Pending Address Requests", addressApprovals, `<a href="account-address-book.html">Address Book</a>`)}
        ${panel("Audit", "Address Approval History", addressApprovalHistory, `<button class="button ghost small" type="button" data-account-toast="Address approval history exported."><i data-lucide="download"></i>Export</button>`)}
        ${panel("Rules", "Who Can Add Addresses?", `
          <div class="account-detail-grid">
            <span><strong>Admin</strong><small>Addresses are approved immediately.</small></span>
            <span><strong>Location Manager</strong><small>Addresses for assigned locations are approved immediately.</small></span>
            <span><strong>Purchase Associate</strong><small>New addresses enter this queue for review.</small></span>
            <span><strong>Audit Trail</strong><small>Approval, rejection, and notes are stored with the company account.</small></span>
          </div>
        `)}
      </section>
    `,
    information: `
      <section class="account-main-grid">
        ${panel("Users", "Account Users", users, `<a href="account-users.html">Manage Users</a>`)}
        ${panel("Profile", "Company Information", `
          <div class="account-setting-list">
            <span><strong>Company Name</strong><small>Palomeque Supply Group</small></span>
            <span><strong>Primary Contact</strong><small>Luis Palomeque | lpalomeque@outlook.com</small></span>
            <span><strong>Account Type</strong><small>Multi-user business account</small></span>
            <span><strong>Buyer Permissions</strong><small>Purchase limits, quote approvals, and tax exemption controls enabled</small></span>
          </div>
        `, `<button class="button primary small" type="button" data-account-toast="Company profile updated.">Save Profile</button>`)}
      </section>
    `,
    users: `
      <section class="account-main-grid">
        ${panel("Team", "Users & Roles", usersTable, `<button class="button primary small" type="button" data-toggle-user-form><i data-lucide="user-plus"></i>Invite User</button>`)}
        ${panel("Invite", "Add a Business User", `
          <form class="business-form" data-user-invite-form>
            <label>Name<input name="name" value="Maria Gomez" required></label>
            <label>Email<input name="email" type="email" value="maria.gomez@example.com" required></label>
            <label>Role<select name="role"><option>Purchase Associate</option><option>Location Manager</option><option>Admin</option></select></label>
            <label>Spending Limit<select name="limit"><option>$500</option><option>$750</option><option>$3,000</option><option>Unlimited</option></select></label>
            <label class="span-2">Approval Notes<textarea name="notes" rows="3">New buyer for south service counter purchasing.</textarea></label>
            <button class="button primary" type="submit">Send Invitation</button>
          </form>
        `)}
      </section>
    `,
    payments: `
      <section class="account-main-grid">
        ${panel("Billing", "Stored Payment Methods", payments, `<button class="button primary small" type="button" data-account-toast="Payment method form opened."><i data-lucide="plus"></i>Add Method</button>`)}
        ${panel("Invoices", "Invoice & Tax Details", `
          <div class="account-detail-grid">
            <span><strong>Billing Email</strong><small>ap@palomequesupply.example</small></span>
            <span><strong>Invoice Delivery</strong><small>Email PDF and account portal copy</small></span>
            <span><strong>Tax Exempt Certificate</strong><small>Review pending | Uploaded Jun 10, 2026</small></span>
            <span><strong>Purchase Order Required</strong><small>Yes, required before checkout</small></span>
          </div>
        `, `<button class="button primary small" type="button" data-account-toast="Invoice settings saved.">Save Billing</button>`)}
      </section>
    `,
    invoices: `
      <section class="account-main-grid">
        ${panel("Billing", "Invoice Center", invoices, `<button class="button primary small" type="button" data-print-invoice-list><i data-lucide="printer"></i>Print Statement</button>`)}
        ${panel("A/R", "Payment Summary", `
          <div class="account-detail-grid">
            <span><strong>Open Balance</strong><small>${money(invoiceData.reduce((sum, invoice) => sum + invoice.balance, 0))}</small></span>
            <span><strong>Terms</strong><small>${businessAccount.terms}</small></span>
            <span><strong>Billing Email</strong><small>ap@palomequesupply.example</small></span>
            <span><strong>Next Due</strong><small>INV-10431 due July 07, 2026</small></span>
          </div>
        `, `<a class="button primary small" href="pay-invoice.html?invoice=INV-10431">Pay Open Balance</a>`)}
      </section>
    `,
    returns: `
      <section class="account-main-grid">
        ${panel("Returns", "Return Requests", returns, `<button class="button primary small" type="button" data-start-return><i data-lucide="plus"></i>Start Return</button>`)}
        ${panel("Create RMA", "Start a Return", `
          <form class="business-form" data-return-form>
            <label>Order Number<input name="order" value="BS-10388" required></label>
            <label>Item or SKU<input name="sku" value="BUSB248154GEC" required></label>
            <label>Quantity<input name="qty" type="number" min="1" value="1" required></label>
            <label>Reason<select name="reason"><option>Duplicate purchase</option><option>Damaged in transit</option><option>Incorrect item received</option><option>No longer needed</option></select></label>
            <label class="span-2">Notes<textarea name="notes" rows="3" placeholder="Add condition notes, box count, and pickup instructions."></textarea></label>
            <button class="button primary" type="submit">Submit Return Request</button>
          </form>
        `)}
      </section>
    `,
    reviews: `
      <section class="account-main-grid">${panel("Reviews", "My Product Reviews", `
        <div class="account-review-list">
          <span><strong>LED Vehicle Lighting Maintenance Kit</strong><small>Rated 5 stars | Reliable kit for fleet service calls.</small></span>
          <span><strong>Fleet Wash Degreaser Concentrate</strong><small>Draft review saved | Waiting for purchase verification.</small></span>
        </div>
      `)}</section>
    `,
    newsletter: `
      <section class="account-main-grid">${panel("Preferences", "Newsletter Subscriptions", `
        <div class="account-preference-list">
          <label><input type="checkbox" checked> Exclusive discounts and promotions</label>
          <label><input type="checkbox" checked> Reorder reminders for saved lists</label>
          <label><input type="checkbox"> New catalog and supplier announcements</label>
          <label><input type="checkbox" checked> Quote and order status notifications</label>
        </div>
      `, `<button class="button primary small" type="button" data-account-toast="Newsletter preferences saved.">Save Preferences</button>`)}</section>
      ${newsletterBlock}
    `,
    quotes: `
      <section class="account-main-grid">
        ${panel("Quotes", "My Quotes", quotes, `<a href="quick-order.html">Start Quote</a>`)}
        ${panel("Quote Support", "Sourcing Requests", `
          <div class="account-detail-grid">
            <span><strong>Preferred Response</strong><small>Email quote PDF and call for substitutions</small></span>
            <span><strong>Default Ship-To</strong><small>Main warehouse dock, Miami operations center</small></span>
            <span><strong>Contract Pricing</strong><small>Apply approved fleet and janitorial contracts first</small></span>
            <span><strong>Open Request</strong><small>Hard-to-find replacement parts list awaiting review</small></span>
          </div>
        `, `<button class="button primary small" type="button" data-account-toast="Quote support request saved.">Save Request</button>`)}
      </section>
    `
  };

  dashboardRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><span>${currentPage.label}</span></div>
    <section class="account-page-head">
      <div>
        <p class="eyebrow">Business account</p>
        <h1>${currentPage.title}</h1>
        <p>${currentPage.summary}</p>
      </div>
      <div class="account-head-actions">
        <div class="account-user-chip">
          <span>Signed in as</span>
          <strong>${currentRole.user}</strong>
          <small>${currentRole.label} | ${currentRole.approvalLimit} approval limit</small>
        </div>
        ${accountRolePreview}
      </div>
    </section>
    <section class="account-page-layout">
      <aside class="account-sidebar" aria-label="Account navigation">
        <article class="account-side-card">
          <h2>My Account</h2>
          <nav class="account-menu">
            ${visibleAccountNav.map(([key, icon, label, href]) => `
              <a class="${key === currentPage.key ? "active" : ""}" href="${href}"><i data-lucide="${icon}"></i> ${label}</a>
            `).join("")}
          </nav>
        </article>
        <article class="account-side-card compact" id="recently-ordered">
          <div class="side-card-head">
            <h2>Recently Ordered</h2>
            <a href="account-orders.html">View All</a>
          </div>
          <div class="mini-order-list">
            <a href="${productUrl("BS-FLT-317")}"><span>LED Vehicle Lighting Kit</span><strong>Reorder</strong></a>
            <a href="${productUrl("BUSB3224574GEC")}"><span>DEWALT Combo Kit</span><strong>Reorder</strong></a>
          </div>
        </article>
        <article class="account-side-card compact">
          <h2>Need Help?</h2>
          <p>Call 646.213.2345 or message support for quotes, order tracking, and account setup.</p>
          <div class="help-actions slim">
            <a class="button primary" href="#contact"><i data-lucide="phone"></i>Call</a>
            <a class="button ghost" href="#contact"><i data-lucide="mail"></i>Email</a>
          </div>
        </article>
      </aside>
      <section class="account-content">
        ${canViewCurrentPage ? pageContent[currentPage.key] || pageContent.overview : restrictedAccess}
      </section>
    </section>
    ${currentPage.key === "newsletter" ? "" : newsletterBlock}
  `;
  refreshIcons();
}

function renderApprovalDetail() {
  if (!approvalDetailRoot) return;

  const params = new URLSearchParams(window.location.search);
  const approvalId = params.get("approval") || "APR-10482";
  const approval = getAccountApprovals().find((item) => item.id === approvalId) || getAccountApprovals()[0];
  const storedRole = localStorage.getItem("buysupply-v3-account-role");
  const currentRoleKey = accountRoleData[storedRole] ? storedRole : "admin";
  const currentRole = accountRoleData[currentRoleKey];
  const canDecideApproval = canApproveRequest(currentRoleKey, currentRole, approval);
  const canTakeDecision = canDecideApproval && ["Pending Approval", "Needs Review"].includes(approval.status);
  const canViewApprovalDetail = canDecideApproval || approval.requester === currentRole.user;
  const accountRolePreview = `
    <div class="account-role-panel account-role-panel-compact" data-account-role-panel>
      <label for="accountRoleSwitch"><span class="eyebrow">Viewing As</span>Demo Role</label>
      <select id="accountRoleSwitch" data-role-switch>
        ${Object.entries(accountRoleData).map(([key, role]) => `<option value="${key}" ${key === currentRoleKey ? "selected" : ""}>${role.label}</option>`).join("")}
      </select>
      <span><small>${currentRole.user} | ${currentRole.orderScope} | ${currentRole.approvalLimit} limit</small></span>
    </div>
  `;
  document.title = `${approval.id} | BuySupply.com Mockup`;

  if (!canViewApprovalDetail) {
    approvalDetailRoot.innerHTML = `
      <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><span>Restricted</span></div>
      <section class="order-detail-head approval-detail-head">
        <div>
          <p class="eyebrow">Approval detail</p>
          <h1>Access Limited</h1>
          <p>${currentRole.label}s can only view approval requests they submitted or requests assigned to them for review.</p>
        </div>
        <div class="account-head-actions">
          <div class="account-user-chip">
            <span>Signed in as</span>
            <strong>${currentRole.user}</strong>
            <small>${currentRole.label} | ${currentRole.approvalLimit} approval limit</small>
          </div>
          ${accountRolePreview}
        </div>
      </section>
      <section class="account-main-grid">
        <article class="account-panel account-wide">
          <div class="account-empty-state">
            <i data-lucide="lock-keyhole"></i>
            <strong>You do not have access to ${approval.id}</strong>
            <span>Use Orders, Quotes, Notifications, or your Account Overview to review items available to this role.</span>
            <a class="button primary" href="account-dashboard.html">Back to Account Overview</a>
          </div>
        </article>
      </section>
    `;
    refreshIcons();
    return;
  }

  approvalDetailRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><a href="account-approvals.html">Approvals</a><span>/</span><span>${approval.id}</span></div>
    <section class="order-detail-head approval-detail-head">
      <div>
        <p class="eyebrow">Approval detail</p>
        <h1>${approval.id}</h1>
        <p>${approval.reason}. Review the request, budget impact, route, and comments before making a decision.</p>
      </div>
      <div class="account-head-actions">
        <div class="account-user-chip">
          <span>Signed in as</span>
          <strong>${currentRole.user}</strong>
          <small>${currentRole.label} | ${currentRole.approvalLimit} approval limit</small>
        </div>
        ${accountRolePreview}
        ${canTakeDecision ? `<div class="order-head-actions">
          <a class="button ghost" href="${approvalTargetLink(approval)}">${approvalTargetLabel(approval)}</a>
          <button class="button primary" type="button" data-approve-request="${approval.id}"><i data-lucide="check"></i>Approve</button>
          <button class="button ghost" type="button" data-reject-request="${approval.id}"><i data-lucide="x"></i>Reject</button>
        </div>` : `<div class="order-head-actions">
          <a class="button ghost" href="${approvalTargetLink(approval)}">${approvalTargetLabel(approval)}</a>
          <a class="button primary" href="account-orders.html">My Orders</a>
        </div>`}
      </div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Request</p><h2>Approval Summary</h2></div><span class="status-pill ${approvalStatusClass(approval.status)}">${approval.status}</span></div>
          <div class="account-detail-grid">
            <span><strong>Reference</strong><small>${approval.ref}</small></span>
            <span><strong>Type</strong><small>${approval.type}</small></span>
            <span><strong>Amount</strong><small>${approval.amount ? money(approval.amount) : "No purchase amount"}</small></span>
            <span><strong>Submitted</strong><small>${approval.submitted} | ${approval.age}</small></span>
            <span><strong>Requester</strong><small>${approval.requester}</small></span>
            <span><strong>Buyer Limit</strong><small>${approval.limit ? money(approval.limit) : "Access review"}</small></span>
          </div>
        </article>
        <div class="order-two-col">
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Routing</p><h2>Approval Chain</h2></div></div>
            <div class="approval-route">
              ${approval.route.split(">").map((step, index) => `<span class="${index === approval.route.split(">").length - 1 ? "current" : ""}"><i data-lucide="${index === approval.route.split(">").length - 1 ? "clock-3" : "check-circle-2"}"></i>${step.trim()}</span>`).join("")}
            </div>
            <div class="account-setting-list">
              <span><strong>Next Approver</strong><small>${approval.nextApprover}</small></span>
              <span><strong>Escalation</strong><small>${approval.escalation}</small></span>
            </div>
          </article>
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Budget</p><h2>Impact</h2></div></div>
            ${canDecideApproval ? `<div class="account-setting-list">
              <span><strong>Cost Center</strong><small>${approval.costCenter}</small></span>
              <span><strong>Impact</strong><small>${approval.budgetImpact}</small></span>
              <span><strong>Approval Trigger</strong><small>${approval.reason}</small></span>
            </div>` : `<div class="account-alert compact"><i data-lucide="lock-keyhole"></i><span>Budget details are visible to approvers and admins only.</span></div>`}
          </article>
        </div>
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Comments</p><h2>Decision Notes</h2></div></div>
          <div class="quote-activity-list">
            <span><i data-lucide="message-square"></i>${approval.requester} submitted this request on ${approval.submitted}.</span>
            ${canDecideApproval ? `<span><i data-lucide="circle-dollar-sign"></i>${approval.budgetImpact}</span>` : `<span><i data-lucide="eye-off"></i>Approver-only budget notes are hidden in requester view.</span>`}
            <span><i data-lucide="shield-alert"></i>${approval.escalation}</span>
          </div>
        </article>
      </div>
      <aside class="order-side">
        <article class="account-side-card">
          <h2>${canTakeDecision ? "Decision" : "Request Status"}</h2>
          <div class="order-action-list">
            ${canTakeDecision ? `<button type="button" data-approve-request="${approval.id}"><i data-lucide="check"></i>Approve Request</button>
            <button type="button" data-reject-request="${approval.id}"><i data-lucide="x"></i>Reject With Reason</button>` : `<button type="button" data-account-toast="${approval.status === "Rejected" ? "This request was rejected." : approval.status === "Order Created" || approval.status === "Approved" ? "This request has been approved." : "Your manager is reviewing this request."}"><i data-lucide="clock-3"></i>${["Rejected", "Approved", "Order Created"].includes(approval.status) ? approval.status : "Awaiting Review"}</button>`}
            <a href="${approvalTargetLink(approval)}"><i data-lucide="external-link"></i>${approvalTargetLabel(approval)}</a>
          </div>
        </article>
        <article class="account-side-card">
          <h2>Audit</h2>
          <div class="approval-list">
            <span><i data-lucide="user"></i>Requester: ${approval.requester}</span>
            <span><i data-lucide="route"></i>${approval.route}</span>
            <span><i data-lucide="timer"></i>${approval.age} old</span>
          </div>
        </article>
      </aside>
    </section>
  `;
  refreshIcons();
}

function renderOrderDetail() {
  if (!orderDetailRoot) return;

  const orders = {
    "BS-10482": {
      id: "BS-10482",
      status: "Processing",
      statusClass: "processing",
      date: "June 18, 2026",
      total: 1248.70,
      po: "PO-FLEET-061826",
      buyer: "Purchasing Team",
      location: "Miami Operations",
      approver: "Operations Manager",
      payment: "Net 30 terms",
      shippingMethod: "BuySupply Freight - Dock Delivery",
      deliveryWindow: "June 27, 2026, 8:00 AM - 12:00 PM",
      tracking: "Pending carrier pickup",
      invoice: "Invoice will be available after shipment",
      items: [
        { id: "BS-FLT-317", qty: 8, price: 76.80, status: "Allocating stock" },
        { id: "BUS885464TRV", qty: 12, price: 14.41, status: "Ready to pick" },
        { id: "BS-FLT-101", qty: 4, price: 64.95, status: "Ready to pick" }
      ],
      steps: ["Order placed", "Approval complete", "Processing", "Packed", "Shipped", "Delivered"],
      activeStep: 2
    },
    "BS-10431": {
      id: "BS-10431",
      status: "Delivered",
      statusClass: "delivered",
      date: "June 04, 2026",
      total: 428.15,
      po: "PO-OFFICE-060426",
      buyer: "Purchasing Team",
      location: "Miami Operations",
      approver: "Luis Palomeque",
      payment: "Visa ending in 2345",
      shippingMethod: "Ground parcel",
      deliveryWindow: "Delivered June 07, 2026 at 10:42 AM",
      tracking: "BSX938201483 delivered to reception",
      invoice: "INV-10431 ready for download",
      items: [
        { id: "BS-1044", qty: 6, price: 42.99, status: "Delivered" },
        { id: "BS-1001", qty: 10, price: 4.89, status: "Delivered" },
        { id: "BS-2208", qty: 4, price: 31.75, status: "Delivered" }
      ],
      steps: ["Order placed", "Approval complete", "Processing", "Packed", "Shipped", "Delivered"],
      activeStep: 5
    },
    "BS-10388": {
      id: "BS-10388",
      status: "Shipped",
      statusClass: "shipped",
      date: "May 22, 2026",
      total: 2109.44,
      po: "PO-TOOLS-052226",
      buyer: "Operations Manager",
      location: "Miami Operations",
      approver: "Luis Palomeque",
      payment: "Net 30 terms",
      shippingMethod: "Freight with liftgate",
      deliveryWindow: "Estimated June 01, 2026",
      tracking: "BSF77492011 in transit",
      invoice: "INV-10388 available",
      items: [
        { id: "BUSB3224574GEC", qty: 3, price: 657.07, status: "Shipped" },
        { id: "BUSB248154GEC", qty: 4, price: 239.26, status: "Shipped" },
        { id: "BS-FLT-344", qty: 6, price: 28.40, status: "Shipped" }
      ],
      steps: ["Order placed", "Approval complete", "Processing", "Packed", "Shipped", "Delivered"],
      activeStep: 4
    }
  };

  const params = new URLSearchParams(window.location.search);
  const order = orders[params.get("order")] || orders["BS-10482"];
  const storedRole = localStorage.getItem("buysupply-v3-account-role");
  const currentRoleKey = accountRoleData[storedRole] ? storedRole : "admin";
  const currentRole = accountRoleData[currentRoleKey];
  if (!canViewOrder(currentRoleKey, currentRole, order)) {
    document.title = "Order Access Limited | BuySupply.com Mockup";
    orderDetailRoot.innerHTML = `
      <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-orders.html">Orders</a><span>/</span><span>Restricted</span></div>
      <section class="confirmation-hero">
        <i data-lucide="lock-keyhole"></i>
        <p class="eyebrow">Order access</p>
        <h1>This order is not available for ${currentRole.label}</h1>
        <p>${currentRole.label}s can only view orders inside their assigned scope. Switch the preview role or return to your available order history.</p>
        <div class="confirmation-actions">
          <a class="button primary" href="account-orders.html">Back to Orders</a>
          <a class="button ghost" href="account-dashboard.html">Account Overview</a>
        </div>
      </section>
    `;
    refreshIcons();
    return;
  }
  const subtotal = order.items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const shipping = order.status === "Delivered" ? 18.50 : 42.00;
  const tax = Math.max(order.total - subtotal - shipping, 0);

  document.title = `Order #${order.id} | BuySupply.com Mockup`;

  orderDetailRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><a href="account-orders.html">My Orders</a><span>/</span><span>#${order.id}</span></div>
    <section class="order-detail-head">
      <div>
        <p class="eyebrow">Customer order</p>
        <h1>Order #${order.id}</h1>
        <p>Placed ${order.date} by ${order.buyer}. This page gives customers a full view of status, items, documents, shipping, billing, and reorder actions.</p>
      </div>
      <div class="order-status-card">
        <span class="status-pill ${order.statusClass}">${order.status}</span>
        <strong>${money(order.total)}</strong>
        <small>${order.po}</small>
      </div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel order-timeline-panel">
          <div class="account-panel-head">
            <div><p class="eyebrow">Tracking</p><h2>Order Progress</h2></div>
            <button class="button primary small" type="button" data-account-toast="Tracking notification preference saved."><i data-lucide="bell"></i>Notify Me</button>
          </div>
          <ol class="order-timeline">
            ${order.steps.map((step, index) => `
              <li class="${index < order.activeStep ? "complete" : index === order.activeStep ? "current" : ""}">
                <span>${index + 1}</span>
                <strong>${step}</strong>
              </li>
            `).join("")}
          </ol>
          <div class="account-detail-grid">
            <span><strong>Tracking</strong><small>${order.tracking}</small></span>
            <span><strong>Delivery Window</strong><small>${order.deliveryWindow}</small></span>
          </div>
        </article>
        <article class="account-panel">
          <div class="account-panel-head">
            <div><p class="eyebrow">Items</p><h2>Products in This Order</h2></div>
            <button class="button primary small" type="button" data-order-reorder="${order.id}"><i data-lucide="shopping-cart"></i>Reorder All</button>
          </div>
          <div class="order-item-table">
            <div class="order-item-head"><span>Item</span><span>Qty</span><span>Status</span><span>Total</span></div>
            ${order.items.map((line) => {
              const product = findProduct(line.id) || { id: line.id, name: line.id, color: "#088eff", icon: "package" };
              return `
                <div class="order-item-row">
                  <div class="order-item-product">
                    ${product.image ? `<img src="${product.image}" alt="${product.name}" loading="lazy">` : `<div class="product-visual mini" style="--visual: ${product.color || "#088eff"}"><i data-lucide="${product.icon || "package"}"></i></div>`}
                    <span><strong><a href="${productUrl(product.id)}">${product.name}</a></strong><small>${product.id} | ${money(line.price)} each</small></span>
                  </div>
                  <span>${line.qty}</span>
                  <span>${line.status}</span>
                  <strong>${money(line.qty * line.price)}</strong>
                </div>
              `;
            }).join("")}
          </div>
        </article>
        <section class="order-two-col">
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Shipping</p><h2>Ship-To Details</h2></div></div>
            <div class="account-setting-list">
              <span><strong>Recipient</strong><small>Palomeque Supply Group - Main Warehouse</small></span>
              <span><strong>Address</strong><small>1200 Commerce Way, Miami, FL 33101</small></span>
              <span><strong>Method</strong><small>${order.shippingMethod}</small></span>
              <span><strong>Receiving Notes</strong><small>Call 646.213.2345 before dock delivery.</small></span>
            </div>
          </article>
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Billing</p><h2>Payment & Documents</h2></div></div>
            <div class="account-setting-list">
              <span><strong>Payment</strong><small>${order.payment}</small></span>
              <span><strong>Approver</strong><small>${order.approver}</small></span>
              <span><strong>Invoice</strong><small>${order.invoice}</small></span>
              <span><strong>Tax Status</strong><small>Business account tax rules applied.</small></span>
            </div>
          </article>
        </section>
      </div>
      <aside class="order-side">
        <article class="account-side-card">
          <h2>Order Summary</h2>
          <div class="order-summary-list">
            <span><small>Subtotal</small><strong>${money(subtotal)}</strong></span>
            <span><small>Shipping</small><strong>${money(shipping)}</strong></span>
            <span><small>Estimated Tax</small><strong>${money(tax)}</strong></span>
            <span class="total"><small>Total</small><strong>${money(order.total)}</strong></span>
          </div>
        </article>
        <article class="account-side-card">
          <h2>Customer Actions</h2>
          <div class="order-action-list">
            <button type="button" data-order-reorder="${order.id}"><i data-lucide="refresh-cw"></i>Reorder All Items</button>
            <button type="button" data-print-document="invoice" data-print-order="${order.id}"><i data-lucide="printer"></i>Print Invoice</button>
            <button type="button" data-print-document="packing-slip" data-print-order="${order.id}"><i data-lucide="printer"></i>Print Packing Slip</button>
            <button type="button" data-account-toast="Return request draft opened."><i data-lucide="undo-2"></i>Start Return</button>
            <button type="button" data-account-toast="Support message prepared for this order."><i data-lucide="message-square"></i>Contact Support</button>
          </div>
        </article>
        <article class="account-side-card">
          <h2>Documents</h2>
          <div class="order-document-list">
            <a href="#" data-print-document="packing-slip" data-print-order="${order.id}"><i data-lucide="file-text"></i>Print Packing Slip</a>
            <a href="#" data-print-document="invoice" data-print-order="${order.id}"><i data-lucide="receipt-text"></i>Print Invoice</a>
            <a href="#" data-account-toast="SDS packet preview opened."><i data-lucide="shield-check"></i>SDS Packet</a>
          </div>
        </article>
      </aside>
    </section>
  `;

  refreshIcons();
}

function renderQuoteDetail() {
  if (!quoteDetailRoot) return;

  const quotes = {
    "Q-8821": {
      id: "Q-8821",
      title: "Warehouse shelving package",
      status: "Waiting for approval",
      statusClass: "processing",
      total: 4820.40,
      expires: "July 12, 2026",
      requestedBy: "Luis Palomeque",
      salesRep: "BuySupply Commercial Desk",
      shipTo: "Main warehouse dock, Miami operations center",
      notes: "Includes pallet rack starter bays, wire decking, safety guards, and freight estimate.",
      items: [
        { name: "Industrial Shelving Starter Bay, 72 in W", sku: "BS-WH-772", qty: 6, price: 425.00 },
        { name: "Wire Decking Panel, 46 in D", sku: "BS-WH-481", qty: 18, price: 74.50 },
        { name: "Rack Guard, Bolt-On, Yellow", sku: "BS-WH-293", qty: 12, price: 78.70 }
      ],
      activity: ["Quote requested June 21, 2026", "Commercial desk added freight estimate", "Waiting for customer approval"]
    },
    "Q-8759": {
      id: "Q-8759",
      title: "Fleet safety restock",
      status: "Ready to order",
      statusClass: "delivered",
      total: 1384.25,
      expires: "July 02, 2026",
      requestedBy: "Operations Manager",
      salesRep: "Fleet Account Team",
      shipTo: "North service counter",
      notes: "Contract pricing applied to fleet lighting, roadside kits, and wash chemicals.",
      items: [
        { name: "LED Vehicle Lighting Maintenance Kit", sku: "BS-FLT-317", qty: 10, price: 72.40 },
        { name: "Highway Safety Kit, Compact Fleet Pack", sku: "BS-FLT-101", qty: 6, price: 59.95 },
        { name: "GAL ZepCitrus Degreaser", sku: "BUS885464TRV", qty: 14, price: 14.41 }
      ],
      activity: ["Quote requested June 14, 2026", "Contract pricing applied", "Ready for checkout conversion"]
    },
    "Q-DRAFT": {
      id: "Q-DRAFT",
      title: "Janitorial annual supply review",
      status: "Draft",
      statusClass: "shipped",
      total: 0,
      expires: "Not submitted",
      requestedBy: "Purchasing Team",
      salesRep: "Not assigned",
      shipTo: "Main warehouse dock, Miami operations center",
      notes: "Draft request for annual janitorial contract review. Add quantities before submitting.",
      items: [
        { name: "Disinfecting Wipes, Commercial Tub", sku: "BS-JAN-110", qty: 0, price: 0 },
        { name: "Can Liners, Heavy Duty", sku: "BS-JAN-410", qty: 0, price: 0 }
      ],
      activity: ["Draft saved yesterday", "Awaiting quantities and target delivery schedule"]
    }
  };

  const quoteId = new URLSearchParams(window.location.search).get("quote") || "Q-8821";
  const quote = quotes[quoteId] || quotes["Q-8821"];
  document.title = `Quote #${quote.id} | BuySupply.com Mockup`;

  quoteDetailRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><a href="account-quotes.html">My Quotes</a><span>/</span><span>#${quote.id}</span></div>
    <section class="order-detail-head">
      <div>
        <p class="eyebrow">Customer quote</p>
        <h1>Quote #${quote.id}</h1>
        <p>${quote.title}. Review quoted items, expiration, notes, and commercial terms before converting the quote into an order.</p>
      </div>
      <div class="order-status-card">
        <span class="status-pill ${quote.statusClass}">${quote.status}</span>
        <strong>${quote.total ? money(quote.total) : "Draft"}</strong>
        <small>Expires: ${quote.expires}</small>
      </div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head">
            <div><p class="eyebrow">Items</p><h2>Quoted Products</h2></div>
            <button class="button primary small" type="button" data-account-toast="Quote items moved to checkout draft."><i data-lucide="shopping-cart"></i>Convert to Order</button>
          </div>
          <div class="quote-item-table">
            <div class="quote-item-head"><span>Item</span><span>SKU</span><span>Qty</span><span>Unit</span><span>Total</span></div>
            ${quote.items.map((item) => `
              <div class="quote-item-row">
                <strong>${item.name}</strong>
                <span>${item.sku}</span>
                <span>${item.qty || "TBD"}</span>
                <span>${item.price ? money(item.price) : "TBD"}</span>
                <strong>${item.qty && item.price ? money(item.qty * item.price) : "TBD"}</strong>
              </div>
            `).join("")}
          </div>
        </article>
        <section class="order-two-col">
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Terms</p><h2>Quote Details</h2></div></div>
            <div class="account-setting-list">
              <span><strong>Requested By</strong><small>${quote.requestedBy}</small></span>
              <span><strong>Sales Contact</strong><small>${quote.salesRep}</small></span>
              <span><strong>Default Ship-To</strong><small>${quote.shipTo}</small></span>
              <span><strong>Notes</strong><small>${quote.notes}</small></span>
            </div>
          </article>
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Activity</p><h2>Quote Timeline</h2></div></div>
            <div class="quote-activity-list">
              ${quote.activity.map((entry) => `<span><i data-lucide="check-circle-2"></i>${entry}</span>`).join("")}
            </div>
          </article>
        </section>
      </div>
      <aside class="order-side">
        <article class="account-side-card">
          <h2>Quote Actions</h2>
          <div class="order-action-list">
            <button type="button" data-account-toast="Quote accepted and checkout draft prepared."><i data-lucide="check"></i>Accept Quote</button>
            <button type="button" data-print-quote="${quote.id}"><i data-lucide="printer"></i>Print Quote</button>
            <button type="button" data-account-toast="Quote PDF download started."><i data-lucide="download"></i>Download PDF</button>
            <button type="button" data-account-toast="Revision request opened."><i data-lucide="message-square"></i>Request Changes</button>
          </div>
        </article>
        <article class="account-side-card">
          <h2>Quote Summary</h2>
          <div class="order-summary-list">
            <span><small>Status</small><strong>${quote.status}</strong></span>
            <span><small>Expiration</small><strong>${quote.expires}</strong></span>
            <span class="total"><small>Total</small><strong>${quote.total ? money(quote.total) : "Draft"}</strong></span>
          </div>
        </article>
      </aside>
    </section>
  `;

  refreshIcons();
}

function cartLineMarkup(item, controls = false) {
  return `
    <div class="business-line-item">
      ${item.image
        ? `<img src="${item.image}" alt="${item.name}" loading="lazy">`
        : `<div class="product-visual mini" style="--visual: ${item.color || "#088eff"}"><i data-lucide="${item.icon || "package"}"></i></div>`}
      <div>
        <strong><a href="${productUrl(item.id)}">${item.name}</a></strong>
        <small>${item.id} | ${money(item.price)} each | Contract eligible</small>
      </div>
      <span>${item.qty}</span>
      <strong>${money(item.qty * item.price)}</strong>
      ${controls ? `<div class="cart-qty-controls compact"><button type="button" data-cart-decrement="${item.id}">-</button><span>${item.qty}</span><button type="button" data-cart-increment="${item.id}">+</button><button class="remove" type="button" data-cart-remove="${item.id}">Remove</button></div>` : ""}
    </div>
  `;
}

function summaryMarkup(summary) {
  return `
    <div class="order-summary-list">
      <span><small>Subtotal</small><strong>${money(summary.subtotal)}</strong></span>
      <span><small>Shipping</small><strong>${summary.shipping === 0 ? "Included" : money(summary.shipping)}</strong></span>
      <span><small>Estimated Tax</small><strong>${money(summary.tax)}</strong></span>
      <span class="total"><small>Total</small><strong>${money(summary.total)}</strong></span>
    </div>
  `;
}

function submitCheckoutOrder(checkoutRoot) {
  const merchandiseSubtotal = cartSubtotal();
  if (merchandiseSubtotal < ORDER_MINIMUM) {
    showAccountToast(`Add ${money(orderMinimumRemaining(merchandiseSubtotal))} more to reach the ${money(ORDER_MINIMUM)} order minimum.`);
    return;
  }

  const po = checkoutRoot?.querySelector('[name="po"]')?.value.trim();
  if (!po) {
    showAccountToast("Purchase order number is required.");
    checkoutRoot?.querySelector('[name="po"]')?.focus();
    return;
  }

  const storedRole = localStorage.getItem("buysupply-v3-account-role");
  const roleKey = accountRoleData[storedRole] ? storedRole : "admin";
  const summary = cartSummary();
  const needsAddressApproval = checkoutRoot?.dataset.addressApprovalRequired === "true";
  const needsSpendApproval = roleKey === "associate" && summary.total > 750;
  const needsManagerApproval = roleKey === "location-manager" && summary.total > 3000;

  if (needsAddressApproval || needsSpendApproval || needsManagerApproval) {
    const approval = createCheckoutApproval(summary, po, roleKey, needsAddressApproval);
    clearCart();
    window.location.href = `approval-detail.html?approval=${approval.id}&submitted=checkout`;
    return;
  }

  clearCart();
  window.location.href = `order-confirmation.html?order=BS-10501&total=${summary.total.toFixed(2)}`;
}

function renderCartPage() {
  if (!cartPageRoot) return;
  const summary = cartSummary();
  const minimumRemaining = orderMinimumRemaining(summary.subtotal);
  const minimumMet = cart.length > 0 && minimumRemaining === 0;
  document.title = "Cart | BuySupply.com Mockup";
  cartPageRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><span>Cart</span></div>
    <section class="order-detail-head">
      <div>
        <p class="eyebrow">Order draft</p>
        <h1>Cart</h1>
        <p>Review items, quantities, saved list options, and account checkout requirements before submitting the order.</p>
      </div>
      <div class="order-status-card">
        <span class="status-pill processing">${cart.length} line items</span>
        <strong>${money(summary.total)}</strong>
        <small>PO required at checkout</small>
      </div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head">
            <div><p class="eyebrow">Items</p><h2>Order Items</h2></div>
            <button class="button ghost small" type="button" data-open-bulk-add><i data-lucide="list-plus"></i>Bulk Add</button>
          </div>
          ${cart.length ? `<div class="business-line-list">${cart.map((item) => cartLineMarkup(item, true)).join("")}</div>` : `<div class="account-empty-state"><i data-lucide="shopping-cart"></i><strong>Your cart is empty</strong><span>Add catalog items, quick order SKUs, or saved purchasing lists to begin.</span><a class="button primary" href="fleet-vehicle-maintenance.html">Shop Fleet Products</a></div>`}
        </article>
        <section class="order-two-col">
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Quick Add</p><h2>Add by SKU</h2></div></div>
            <form class="business-form compact-form" data-cart-quick-add>
              <label>SKU<input name="sku" value="BS-FLT-101" required></label>
              <label>Qty<input name="qty" type="number" min="1" value="2" required></label>
              <button class="button primary" type="submit">Add Item</button>
            </form>
          </article>
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Saved Lists</p><h2>Routine Purchasing</h2></div></div>
            <div class="account-setting-list">
              ${savedListData.map((list) => `<span><strong>${list.name}</strong><small>${list.items.length} items | <button type="button" data-add-saved-list="${list.id}">Add list to cart</button></small></span>`).join("")}
            </div>
          </article>
        </section>
      </div>
      <aside class="order-side">
        <article class="account-side-card">
          <h2>Cart Summary</h2>
          ${summaryMarkup(summary)}
        </article>
        <article class="account-side-card">
          <h2>Checkout Requirements</h2>
          <div class="approval-list">
            <span><i data-lucide="user-round-check"></i> BuySupply account required</span>
            <span><i data-lucide="shopping-bag"></i> $100 merchandise minimum</span>
            <span><i data-lucide="file-check-2"></i> Purchase order number</span>
            <span><i data-lucide="landmark"></i> Net terms or stored card</span>
            <span><i data-lucide="shield-check"></i> Tax exemption review support</span>
          </div>
          ${minimumMet
            ? `<div class="account-alert compact success"><i data-lucide="check-circle-2"></i><span>$100 order minimum reached.</span></div><a class="button primary full" href="checkout.html">Proceed to Checkout</a>`
            : `<div class="account-alert compact"><i data-lucide="shopping-bag"></i><span>${cart.length ? `Add ${money(minimumRemaining)} more to reach the $100 order minimum.` : "Orders start at $100."}</span></div><a class="button primary full" href="checkout.html" aria-disabled="true" tabindex="-1">Proceed to Checkout</a>`}
        </article>
      </aside>
    </section>
    <section class="business-modal-backdrop" data-bulk-add-modal hidden>
      <div class="business-modal" role="dialog" aria-modal="true" aria-labelledby="bulkAddTitle">
        <div class="business-modal-head">
          <div>
            <p class="eyebrow">Bulk add</p>
            <h2 id="bulkAddTitle">Add Items by SKU</h2>
          </div>
          <button class="icon-button" type="button" data-close-bulk-add aria-label="Close bulk add"><i data-lucide="x"></i></button>
        </div>
        <p class="business-modal-copy">Enter item numbers and quantities, paste SKUs separated by commas, or paste two columns from a spreadsheet: SKU and quantity.</p>
        <div class="bulk-paste-box">
          <label>Paste SKU list or SKU / Qty columns
            <textarea data-bulk-sku-list rows="4" placeholder="BS-FLT-317, 4&#10;BUSB248154GEC, 2&#10;BS-FLT-101, 6"></textarea>
          </label>
          <button class="button ghost" type="button" data-import-bulk-skus><i data-lucide="rows-3"></i>Load SKUs</button>
        </div>
        <div class="bulk-add-table" data-bulk-add-table>
          <div class="quick-row quick-head"><span>Item / SKU</span><span>Qty</span><span>Matched item</span><span></span></div>
          ${["BS-FLT-317", "BUSB248154GEC", "BS-FLT-101"].map((id, index) => {
            return bulkRowMarkup(id, index + 1);
          }).join("")}
        </div>
        <div class="business-modal-actions">
          <button class="button ghost" type="button" data-add-bulk-row><i data-lucide="plus"></i>Add Row</button>
          <button class="button primary" type="button" data-submit-bulk-add><i data-lucide="shopping-cart"></i>Add Items to Cart</button>
        </div>
      </div>
    </section>
  `;
  refreshIcons();
}

function renderCheckoutPage() {
  if (!checkoutPageRoot) return;
  const summary = cartSummary();
  const storedRole = localStorage.getItem("buysupply-v3-account-role");
  const currentRoleKey = accountRoleData[storedRole] ? storedRole : "admin";
  const currentRole = accountRoleData[currentRoleKey];
  const checkoutNeedsSpendApproval = currentRoleKey === "associate" && summary.total > 750;
  const checkoutNeedsManagerApproval = currentRoleKey === "location-manager" && summary.total > 3000;
  const minimumMet = summary.subtotal >= ORDER_MINIMUM;
  document.title = "Checkout | BuySupply.com Mockup";
  if (!cart.length) {
    checkoutPageRoot.innerHTML = `
      <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="cart.html">Cart</a><span>/</span><span>Checkout</span></div>
      <section class="confirmation-hero">
        <i data-lucide="shopping-cart"></i>
        <p class="eyebrow">Checkout paused</p>
        <h1>Your cart is empty.</h1>
        <p>Add catalog products, quick order SKUs, or saved purchasing lists before placing a business order.</p>
        <div class="confirmation-actions">
          <a class="button primary" href="fleet-vehicle-maintenance.html">Shop Products</a>
          <a class="button ghost" href="account-saved-lists.html">Open Saved Lists</a>
        </div>
      </section>
    `;
    refreshIcons();
    return;
  }
  checkoutPageRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="cart.html">Cart</a><span>/</span><span>Checkout</span></div>
    <section class="order-detail-head">
      <div>
        <p class="eyebrow">Secure business checkout</p>
        <h1>Checkout</h1>
        <p>Confirm shipping, billing, purchase order details, approval routing, and order review for ${businessAccount.name}.</p>
      </div>
      <div class="order-status-card">
        <span class="status-pill delivered">Account approved</span>
        <strong>${money(summary.total)}</strong>
        <small>${currentRole.label} preview | ${businessAccount.terms}</small>
      </div>
    </section>
    <section class="checkout-layout" data-place-order>
      <div class="order-main">
        <ol class="checkout-steps">
          <li class="complete"><span>1</span><strong>Account</strong><small>${businessAccount.name}</small></li>
          <li class="current"><span>2</span><strong>Details</strong><small>PO, shipping, payment</small></li>
          <li><span>3</span><strong>Review</strong><small>Submit order</small></li>
        </ol>
        <section class="order-two-col">
          <article class="account-panel">
            <div class="account-panel-head">
              <div><p class="eyebrow">Shipping</p><h2>Delivery Address</h2></div>
              <button class="button ghost small" type="button" data-toggle-address-form><i data-lucide="plus"></i>Add Address</button>
            </div>
            <div class="account-setting-list">
              <label><input type="radio" name="shipTo" checked> Main warehouse dock <small>${businessAccount.shipping}</small></label>
              <label><input type="radio" name="shipTo"> Branch delivery counter <small>North service counter, attention Purchasing Team</small></label>
            </div>
            <div class="checkout-address-result" aria-live="polite"></div>
            <div class="checkout-address-form" hidden>
              <div class="account-alert compact">
                <i data-lucide="shield-check"></i>
                <span>Admins and location managers can add approved ship-to addresses. Purchase associates can submit new addresses for approval.</span>
              </div>
              <div class="business-form" data-checkout-address-form>
                <label>Your Role
                  <select name="role">
                    <option value="admin">Admin</option>
                    <option value="location-manager">Location Manager</option>
                    <option value="purchase-associate">Purchase Associate</option>
                  </select>
                </label>
                <label>Location Name<input name="locationName" value="South Service Counter" required></label>
                <label class="span-2">Street Address<input name="street" value="4500 Industrial Park Dr" required></label>
                <label>City<input name="city" value="Miami" required></label>
                <label>State<select name="state"><option>FL</option><option>GA</option><option>NC</option><option>TX</option></select></label>
                <label>ZIP Code<input name="zip" value="33142" required></label>
                <label>Receiving Contact<input name="contact" value="${businessAccount.contact}" required></label>
                <label class="span-2">Dock / Delivery Notes<textarea name="notes" rows="3">Use receiving door 3. Call before delivery.</textarea></label>
                <button class="button primary" type="button" data-save-checkout-address>Save Address</button>
              </div>
            </div>
          </article>
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Delivery</p><h2>Shipping Method</h2></div></div>
            <div class="account-setting-list">
              <label><input type="radio" name="method" checked> BuySupply Freight - Dock Delivery <small>${summary.shipping === 0 ? "Included" : money(summary.shipping)}</small></label>
              <label><input type="radio" name="method"> Ground parcel split shipment <small>$28.50</small></label>
            </div>
          </article>
        </section>
          <article class="account-panel">
            <div class="account-panel-head"><div><p class="eyebrow">Billing</p><h2>Payment & Purchase Order</h2></div></div>
            ${(checkoutNeedsSpendApproval || checkoutNeedsManagerApproval) ? `<div class="account-alert compact"><i data-lucide="shield-alert"></i><span>This checkout will be submitted for approval because ${money(summary.total)} exceeds the ${currentRole.label} limit of ${currentRole.approvalLimit}.</span></div>` : ""}
            <div class="business-form">
            <label>Purchase Order Number<input name="po" value="PO-WEB-062526" required></label>
            <label>Payment Method<select name="payment"><option>Net 30 terms</option><option>Visa ending in 2345</option><option>Request invoice approval</option></select></label>
            <label>Cost Center<input name="costCenter" value="OPS-FLEET-2026"></label>
            <label>Approver<select name="approver"><option>Operations Manager</option><option>Luis Palomeque</option><option>Purchasing Team</option></select></label>
            <label class="span-2">Delivery Notes<textarea name="notes" rows="3">Call ${businessAccount.phone} before dock delivery. Liftgate required for branch shipments.</textarea></label>
          </div>
        </article>
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Review</p><h2>Items</h2></div><a href="cart.html">Edit Cart</a></div>
          <div class="business-line-list">${cart.map((item) => cartLineMarkup(item)).join("")}</div>
        </article>
      </div>
      <aside class="order-side">
        <article class="account-side-card">
          <h2>Order Summary</h2>
          ${summaryMarkup(summary)}
        </article>
        <article class="account-side-card">
          <h2>Submit Order</h2>
          <div class="approval-list">
            <span><i data-lucide="check-circle-2"></i> Business account verified</span>
            <span><i data-lucide="${minimumMet ? "check-circle-2" : "shopping-bag"}"></i> $100 merchandise minimum ${minimumMet ? "met" : "required"}</span>
            <span><i data-lucide="check-circle-2"></i> PO number required</span>
            <span><i data-lucide="check-circle-2"></i> Invoice copy will be sent to AP</span>
            ${(checkoutNeedsSpendApproval || checkoutNeedsManagerApproval) ? `<span><i data-lucide="clock-3"></i> Approval request will be created</span>` : `<span><i data-lucide="check-circle-2"></i> No approval required for this role</span>`}
          </div>
          ${minimumMet ? "" : `<div class="account-alert compact"><i data-lucide="shopping-bag"></i><span>Add ${money(orderMinimumRemaining(summary.subtotal))} more before placing this order.</span></div>`}
          <button class="button primary full" type="button" data-submit-order ${minimumMet ? "" : "disabled"}>${(checkoutNeedsSpendApproval || checkoutNeedsManagerApproval) ? "Submit for Approval" : "Place Order"}</button>
          <a class="button ghost full" href="cart.html">Return to Cart</a>
        </article>
      </aside>
    </section>
  `;
  refreshIcons();
}

function renderConfirmationPage() {
  if (!confirmationPageRoot) return;
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get("order") || "BS-10501";
  const total = Number(params.get("total")) || 1184.62;
  document.title = `Order #${orderId} Confirmed | BuySupply.com Mockup`;
  confirmationPageRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><span>Order Confirmation</span></div>
    <section class="confirmation-hero">
      <i data-lucide="circle-check-big"></i>
      <p class="eyebrow">Order submitted</p>
      <h1>Thank you. Order #${orderId} is confirmed.</h1>
      <p>A confirmation email, invoice copy, and order packet were sent to ${businessAccount.email}. The order is pending warehouse allocation and approval review.</p>
      <div class="confirmation-actions">
        <a class="button primary" href="order-detail.html?order=BS-10482">View Order Status</a>
        <a class="button ghost" href="account-orders.html">All Orders</a>
        <button class="button ghost" type="button" data-print-document="invoice" data-print-order="${orderId}"><i data-lucide="printer"></i>Print Confirmation</button>
      </div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Next steps</p><h2>What Happens Next</h2></div></div>
          <ol class="order-timeline">
            ${["Submitted", "Approval review", "Warehouse allocation", "Packed", "Shipped", "Delivered"].map((step, index) => `<li class="${index === 0 ? "current" : ""}"><span>${index + 1}</span><strong>${step}</strong></li>`).join("")}
          </ol>
          <div class="account-detail-grid">
            <span><strong>Purchase Order</strong><small>PO-WEB-062526</small></span>
            <span><strong>Payment</strong><small>${businessAccount.terms}</small></span>
            <span><strong>Ship-To</strong><small>${businessAccount.shipping}</small></span>
            <span><strong>Customer Support</strong><small>${businessAccount.phone}</small></span>
          </div>
        </article>
      </div>
      <aside class="order-side">
        <article class="account-side-card">
          <h2>Order Total</h2>
          <div class="order-summary-list"><span class="total"><small>Total</small><strong>${money(total)}</strong></span></div>
        </article>
      </aside>
    </section>
  `;
  refreshIcons();
}

function invoiceLines(invoiceId) {
  const map = {
    "INV-10431": [
      { id: "BS-1044", qty: 6, price: 42.99 },
      { id: "BS-1001", qty: 10, price: 4.89 },
      { id: "BS-2208", qty: 4, price: 31.75 }
    ],
    "INV-10388": [
      { id: "BUSB3224574GEC", qty: 3, price: 657.07 },
      { id: "BUSB248154GEC", qty: 4, price: 239.26 },
      { id: "BS-FLT-344", qty: 6, price: 28.40 }
    ],
    "INV-10276": [
      { id: "BS-FLT-317", qty: 4, price: 76.80 },
      { id: "BUS885464TRV", qty: 8, price: 14.41 },
      { id: "BS-FLT-101", qty: 3, price: 64.95 }
    ]
  };
  return map[invoiceId] || map["INV-10431"];
}

function renderInvoiceDetail() {
  if (!invoiceDetailRoot) return;
  const params = new URLSearchParams(window.location.search);
  const invoice = invoiceData.find((item) => item.id === params.get("invoice")) || invoiceData[0];
  const lines = invoiceLines(invoice.id);
  const subtotal = lines.reduce((sum, line) => sum + line.qty * line.price, 0);
  const shipping = Math.max(invoice.amount - subtotal - invoice.amount * .06, 0);
  const tax = Math.max(invoice.amount - subtotal - shipping, 0);
  document.title = `${invoice.id} | BuySupply.com Mockup`;

  invoiceDetailRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><a href="account-invoices.html">Invoices</a><span>/</span><span>${invoice.id}</span></div>
    <section class="order-detail-head">
      <div>
        <p class="eyebrow">Invoice detail</p>
        <h1>${invoice.id}</h1>
        <p>Invoice for order <a href="order-detail.html?order=${invoice.order}">${invoice.order}</a>. Review line items, balance, due date, payment status, and print/download actions.</p>
      </div>
      <div class="order-status-card">
        <span class="status-pill ${invoice.status === "Paid" ? "delivered" : "processing"}">${invoice.status}</span>
        <strong>${money(invoice.balance)}</strong>
        <small>Due ${invoice.due}</small>
      </div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Items</p><h2>Invoice Line Items</h2></div><a href="order-detail.html?order=${invoice.order}">View Order</a></div>
          <div class="order-item-table">
            <div class="order-item-head"><span>Item</span><span>Qty</span><span>Unit</span><span>Total</span></div>
            ${lines.map((line) => {
              const product = findProduct(line.id) || { id: line.id, name: line.id, icon: "package", color: "#088eff" };
              return `
                <div class="order-item-row">
                  <div class="order-item-product">
                    ${product.image ? `<img src="${product.image}" alt="${product.name}" loading="lazy">` : `<div class="product-visual mini" style="--visual: ${product.color || "#088eff"}"><i data-lucide="${product.icon || "package"}"></i></div>`}
                    <span><strong><a href="${productUrl(product.id)}">${product.name}</a></strong><small>${product.id}</small></span>
                  </div>
                  <span>${line.qty}</span>
                  <span>${money(line.price)}</span>
                  <strong>${money(line.qty * line.price)}</strong>
                </div>
              `;
            }).join("")}
          </div>
        </article>
        <section class="order-two-col">
          <article class="account-panel"><div class="account-panel-head"><div><p class="eyebrow">Bill-To</p><h2>Billing Address</h2></div></div><div class="account-setting-list"><span><strong>${businessAccount.name}</strong><small>${businessAccount.billing}</small></span><span><strong>AP Email</strong><small>ap@palomequesupply.example</small></span></div></article>
          <article class="account-panel"><div class="account-panel-head"><div><p class="eyebrow">Terms</p><h2>Payment Terms</h2></div></div><div class="account-setting-list"><span><strong>${businessAccount.terms}</strong><small>Invoice date ${invoice.date}; due ${invoice.due}</small></span><span><strong>Status</strong><small>${invoice.status === "Paid" ? "Paid in full" : "Open balance available for online payment"}</small></span></div></article>
        </section>
      </div>
      <aside class="order-side">
        <article class="account-side-card"><h2>Invoice Summary</h2>${summaryMarkup({ subtotal, shipping, tax, total: invoice.amount })}<div class="order-summary-list"><span class="total"><small>Balance</small><strong>${money(invoice.balance)}</strong></span></div></article>
        <article class="account-side-card"><h2>Actions</h2><div class="order-action-list"><button type="button" data-print-document="invoice" data-print-order="${invoice.id}"><i data-lucide="printer"></i>Print Invoice</button><button type="button" data-account-toast="Invoice PDF download started."><i data-lucide="download"></i>Download PDF</button>${invoice.balance > 0 ? `<a href="pay-invoice.html?invoice=${invoice.id}"><i data-lucide="credit-card"></i>Pay Invoice</a>` : `<button type="button" data-account-toast="Payment receipt opened."><i data-lucide="receipt-text"></i>View Receipt</button>`}</div></article>
      </aside>
    </section>
  `;
  refreshIcons();
}

function renderReturnDetail() {
  if (!returnDetailRoot) return;
  const params = new URLSearchParams(window.location.search);
  const rma = returnData.find((item) => item.id === params.get("rma")) || returnData[0];
  document.title = `${rma.id} | BuySupply.com Mockup`;
  returnDetailRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-dashboard.html">My Account</a><span>/</span><a href="account-returns.html">Returns</a><span>/</span><span>${rma.id}</span></div>
    <section class="order-detail-head">
      <div><p class="eyebrow">Return detail</p><h1>${rma.id}</h1><p>Return request for order <a href="order-detail.html?order=${rma.order}">${rma.order}</a>. Track approval, label status, pickup notes, and expected credit.</p></div>
      <div class="order-status-card"><span class="status-pill ${rma.status === "Approved" ? "delivered" : "processing"}">${rma.status}</span><strong>${rma.order}</strong><small>${rma.reason}</small></div>
    </section>
    <section class="order-detail-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Progress</p><h2>RMA Status</h2></div><button class="button primary small" type="button" data-account-toast="Return status notification saved."><i data-lucide="bell"></i>Notify Me</button></div>
          <ol class="order-timeline">
            ${["Requested", "Reviewed", "Approved", "Label issued", "Received", "Credit posted"].map((step, index) => `<li class="${index < 3 && rma.status === "Approved" ? "complete" : index === 2 ? "current" : ""}"><span>${index + 1}</span><strong>${step}</strong></li>`).join("")}
          </ol>
          <div class="account-detail-grid"><span><strong>Item</strong><small>${rma.item}</small></span><span><strong>Resolution</strong><small>${rma.resolution}</small></span><span><strong>Requested</strong><small>${rma.date}</small></span><span><strong>Reason</strong><small>${rma.reason}</small></span></div>
        </article>
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Instructions</p><h2>Return Instructions</h2></div></div>
          <div class="account-setting-list"><span><strong>Pack Items</strong><small>Include original packaging when available and mark ${rma.id} on the box.</small></span><span><strong>Pickup</strong><small>Carrier pickup can be scheduled from the customer actions panel.</small></span><span><strong>Credit</strong><small>Credit memo posts after warehouse inspection.</small></span></div>
        </article>
      </div>
      <aside class="order-side">
        <article class="account-side-card"><h2>Customer Actions</h2><div class="order-action-list"><button type="button" data-account-toast="Return label print view prepared."><i data-lucide="printer"></i>Print Label</button><button type="button" data-account-toast="Pickup scheduler opened."><i data-lucide="truck"></i>Schedule Pickup</button><button type="button" data-account-toast="Support message prepared for this RMA."><i data-lucide="message-square"></i>Contact Support</button></div></article>
      </aside>
    </section>
  `;
  refreshIcons();
}

function renderPayInvoice() {
  if (!payInvoiceRoot) return;
  const params = new URLSearchParams(window.location.search);
  const invoice = invoiceData.find((item) => item.id === params.get("invoice")) || invoiceData.find((item) => item.balance > 0) || invoiceData[0];
  document.title = `Pay ${invoice.id} | BuySupply.com Mockup`;
  payInvoiceRoot.innerHTML = `
    <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-invoices.html">Invoices</a><span>/</span><span>Pay ${invoice.id}</span></div>
    <section class="order-detail-head">
      <div><p class="eyebrow">Payment</p><h1>Pay Invoice</h1><p>Submit an invoice payment for ${businessAccount.name}. This mockup shows card, ACH, and remittance confirmation states.</p></div>
      <div class="order-status-card"><span class="status-pill processing">Open Balance</span><strong>${money(invoice.balance)}</strong><small>${invoice.id}</small></div>
    </section>
    <section class="checkout-layout">
      <div class="order-main">
        <article class="account-panel">
          <div class="account-panel-head"><div><p class="eyebrow">Payment Details</p><h2>Payment Method</h2></div></div>
          <form class="business-form" data-pay-invoice-form>
            <label>Invoice<input name="invoice" value="${invoice.id}" readonly></label>
            <label>Amount<input name="amount" value="${invoice.balance.toFixed(2)}" required></label>
            <label>Payment Method<select name="method"><option>ACH ending 4872</option><option>Visa ending in 2345</option><option>New bank account</option></select></label>
            <label>Remittance Email<input name="email" type="email" value="ap@palomequesupply.example"></label>
            <label class="span-2">Memo<textarea name="memo" rows="3">Payment for ${invoice.id}, order ${invoice.order}</textarea></label>
            <button class="button primary" type="submit">Submit Payment</button>
          </form>
        </article>
      </div>
      <aside class="order-side">
        <article class="account-side-card"><h2>Invoice Summary</h2><div class="order-summary-list"><span><small>Invoice</small><strong>${invoice.id}</strong></span><span><small>Due</small><strong>${invoice.due}</strong></span><span class="total"><small>Balance</small><strong>${money(invoice.balance)}</strong></span></div></article>
      </aside>
    </section>
  `;
  refreshIcons();
}

function renderCart() {
  if (!cartCount || !cartTotal || !cartItems || !cartEmpty) return;

  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.qty * item.price, 0);
  const cartFooter = document.querySelector(".cart-footer");
  const checkoutButton = cartFooter?.querySelector("[data-checkout]");
  const minimumStatus = cartFooter?.querySelector("[data-cart-minimum-status]");
  const minimumRemaining = orderMinimumRemaining(subtotal);
  const minimumMet = cart.length > 0 && minimumRemaining === 0;

  cartCount.textContent = totalQty;
  cartTotal.textContent = money(subtotal);
  cartEmpty.classList.toggle("visible", cart.length === 0);
  if (checkoutButton) checkoutButton.disabled = !minimumMet;
  if (minimumStatus) {
    minimumStatus.classList.toggle("met", minimumMet);
    minimumStatus.textContent = minimumMet
      ? "$100 order minimum reached. You’re ready for checkout."
      : cart.length
        ? `Add ${money(minimumRemaining)} more to reach the $100 order minimum.`
        : "Orders start at $100.";
  }
  if (cartFooter && !cartFooter.querySelector(".view-cart-link")) {
    cartFooter.querySelector("[data-checkout]")?.insertAdjacentHTML("beforebegin", `<a class="button ghost full view-cart-link" href="cart.html">View Cart</a>`);
  }

  cartItems.innerHTML = cart.map((item) => `
    <div class="cart-item">
      ${item.image
        ? `<img src="${item.image}" alt="${item.name}" loading="lazy">`
        : `<div class="product-visual mini" style="--visual: ${item.color || "#088eff"}" aria-label="${item.name}">
            <i data-lucide="${item.icon || "package"}"></i>
          </div>`}
      <div>
        <h3>${item.name}</h3>
        <span>${item.id}</span>
        <div class="cart-qty-controls" aria-label="Quantity controls for ${item.name}">
          <button type="button" data-cart-decrement="${item.id}" aria-label="Decrease ${item.name} quantity">-</button>
          <span>${item.qty}</span>
          <button type="button" data-cart-increment="${item.id}" aria-label="Increase ${item.name} quantity">+</button>
          <button class="remove" type="button" data-cart-remove="${item.id}">Remove</button>
        </div>
      </div>
      <strong class="cart-line-total">${money(item.price * item.qty)}</strong>
    </div>
  `).join("");

  saveCart();
  refreshIcons();
}

function updateCartQuantity(id, delta) {
  const item = cart.find((cartItem) => cartItem.id === id);
  if (!item) return;

  item.qty += delta;
  if (item.qty <= 0) {
    const index = cart.findIndex((cartItem) => cartItem.id === id);
    cart.splice(index, 1);
  }

  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
}

function removeCartItem(id) {
  const index = cart.findIndex((cartItem) => cartItem.id === id);
  if (index === -1) return;
  cart.splice(index, 1);
  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
}

function reorderOrder(orderId) {
  const orderItems = {
    "BS-10482": [
      ["BS-FLT-317", 8],
      ["BUS885464TRV", 12],
      ["BS-FLT-101", 4]
    ],
    "BS-10431": [
      ["BS-1044", 6],
      ["BS-1001", 10],
      ["BS-2208", 4]
    ],
    "BS-10388": [
      ["BUSB3224574GEC", 3],
      ["BUSB248154GEC", 4],
      ["BS-FLT-344", 6]
    ]
  }[orderId] || [];

  orderItems.forEach(([id, qty]) => {
    const product = findProduct(id);
    if (!product) return;
    const existing = cart.find((item) => item.id === id);
    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({ ...product, qty });
    }
  });

  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
  openCart();
  showAccountToast(`Order #${orderId} items added to cart.`);
}

function addToCart(id) {
  const product = findProduct(id) || products.find((item) => item.id === id);
  if (!product) return;
  if (product.status === "discontinued") {
    showAccountToast(`${product.id} is discontinued. Open the product page to review its replacement.`);
    return;
  }
  const existing = cart.find((item) => item.id === id);

  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ ...product, qty: 1 });
  }

  saveCart();
  renderCart();
  renderCartPage();
  renderCheckoutPage();
  openCart();
}

function openCart() {
  if (!cartPanel || !scrim) return;
  cartPanel.classList.add("open");
  cartPanel.setAttribute("aria-hidden", "false");
  scrim.classList.add("visible");
}

function closeCart() {
  if (!cartPanel || !scrim) return;
  cartPanel.classList.remove("open");
  cartPanel.setAttribute("aria-hidden", "true");
  scrim.classList.remove("visible");
}

function openAuth(showRegister = false) {
  if (document.body.dataset.page !== "create-account") {
    window.location.href = "checkout.html?account=1&mode=" + (showRegister ? "register" : "signin");
    return false;
  }
  if (!modalBackdrop || !authStart || !registerFlow) {
    window.location.href = showRegister ? "checkout.html?mode=register" : "checkout.html?mode=signin";
    return false;
  }
  modalBackdrop.classList.add("visible");
  modalBackdrop.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  if (showRegister) {
    authStart.classList.remove("active");
    registerFlow.classList.add("active");
    authModal?.removeAttribute("aria-labelledby");
    authModal?.setAttribute("aria-label", "Request a business account");
    setStep(1);
  } else {
    authStart.classList.add("active");
    registerFlow.classList.remove("active");
    authModal?.removeAttribute("aria-label");
    authModal?.setAttribute("aria-labelledby", "authTitle");
  }
  return true;
}

function closeAuth() {
  if (!modalBackdrop) return;
  modalBackdrop.classList.remove("visible");
  modalBackdrop.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function isBrowseGateDemoMode() {
  return new URLSearchParams(window.location.search).get("browseGate") === "demo";
}

function currentBrowsePage() {
  return document.body.dataset.page || "home";
}

function isCatalogBrowsingPage() {
  const page = currentBrowsePage();
  if (browseGateConfig.catalogPages.includes(page)) return true;
  return /^\/(catalog|category|search-results|product-detail|fleet-vehicle-maintenance)/.test(window.location.pathname);
}

function isLandingBrowsingPage() {
  const page = currentBrowsePage();
  return page === "home" || page === "about-us" || page === "contact";
}

function isGuestBrowseGateEligible() {
  if (window.BuySupplyCustomer?.current) return false;
  if (isBrowseGateDemoMode()) return true;
  if (isLandingBrowsingPage()) return false;
  return isCatalogBrowsingPage();
}

function hasReachedCatalogScrollGate() {
  const documentHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const viewportBottom = window.scrollY + window.innerHeight;
  const reachedPercent = viewportBottom >= documentHeight * browseGateConfig.scrollPercent;
  return window.scrollY > browseGateConfig.scrollDepth || reachedPercent;
}

function isBrowseGateUnlocked() {
  return sessionStorage.getItem(browseGateConfig.storageKey) === "true";
}

function isBrowseGateBannerCollapsed() {
  return sessionStorage.getItem(browseGateConfig.bannerDismissedKey) === "true";
}

function ensureBrowseGate() {
  let gate = document.querySelector("[data-browse-gate]");
  if (gate) return gate;

  gate = document.createElement("section");
  gate.className = "browse-gate-backdrop";
  gate.setAttribute("data-browse-gate", "");
  gate.setAttribute("hidden", "");
  gate.innerHTML = `
    <div class="browse-gate-modal" role="dialog" aria-modal="true" aria-labelledby="browseGateTitle">
      <div class="browse-gate-visual">
        <img src="logo.svg" alt="BuySupply.com">
        <span><i data-lucide="lock-keyhole"></i></span>
      </div>
      <div class="browse-gate-content">
        <p class="eyebrow">Business account required</p>
        <h2 id="browseGateTitle">Keep browsing with a Buy Supply account.</h2>
        <p>Guest browsing is limited. Sign in or open a free business account to keep viewing products, pricing, saved lists, and checkout options.</p>
        <div class="browse-benefit-grid" aria-label="Business account benefits">
          <span><i data-lucide="badge-dollar-sign"></i><strong>Special pricing</strong><small>Access millions of SKUs with negotiated pricing, closeouts, and promotions.</small></span>
          <span><i data-lucide="receipt-text"></i><strong>Net terms</strong><small>Approved customers can use purchase orders and business payment terms.</small></span>
          <span><i data-lucide="users-round"></i><strong>Team controls</strong><small>Add buyers, managers, approval limits, and location-based permissions.</small></span>
          <span><i data-lucide="repeat-2"></i><strong>Faster reorders</strong><small>Use order history, saved lists, quotes, and favorite products.</small></span>
        </div>
        <div class="browse-gate-actions">
          <button class="button primary" type="button" data-browse-gate-register>Open a Business Account</button>
          <button class="button outline" type="button" data-browse-gate-login>Log In</button>
          <button class="button text" type="button" data-browse-gate-continue>Continue Browsing</button>
        </div>
        <p class="browse-gate-support">Questions? <a href="mailto:support@buysupply.com">support@buysupply.com</a> or <a href="tel:6462132345">646.213.2345</a></p>
      </div>
    </div>
  `;
  document.body.appendChild(gate);
  return gate;
}

function ensureBrowseGateBanner() {
  let banner = document.querySelector("[data-browse-gate-banner]");
  if (banner) return banner;

  banner = document.createElement("aside");
  banner.className = "browse-gate-banner";
  banner.setAttribute("data-browse-gate-banner", "");
  banner.setAttribute("hidden", "");
  banner.innerHTML = `
    <div>
      <strong>Register for full access</strong>
      <span>Create a free business account for negotiated pricing, closeouts, saved lists, quotes, and faster checkout.</span>
    </div>
    <div class="browse-gate-banner-actions">
      <a class="button primary" href="checkout.html?mode=register" aria-label="Register for full access" data-browse-gate-register>Register</a>
      <a class="button outline" href="checkout.html?mode=signin" data-browse-gate-login>Log In</a>
      <button type="button" class="icon-button" aria-label="Collapse account access message" data-browse-gate-banner-dismiss><i data-lucide="x"></i></button>
    </div>
  `;
  return banner;
}

function placeBrowseGateBanner(banner, collapsed = false) {
  const navInner = document.querySelector(".site-header .nav-inner");
  const siteHeader = document.querySelector(".site-header");
  banner.classList.toggle("browse-gate-nav-offer", collapsed);

  if (collapsed && navInner) {
    navInner.appendChild(banner);
  } else if (siteHeader) {
    siteHeader.insertAdjacentElement("afterend", banner);
  } else {
    document.body.prepend(banner);
  }
}

function showBrowseGateBanner() {
  if (!isGuestBrowseGateEligible()) return;
  const banner = ensureBrowseGateBanner();
  placeBrowseGateBanner(banner, isBrowseGateBannerCollapsed());
  banner.hidden = false;
  document.body.classList.add("browse-gate-banner-visible");
  refreshIcons();
}

function hideBrowseGateBanner(dismiss = false) {
  if (dismiss) {
    sessionStorage.setItem(browseGateConfig.bannerDismissedKey, "true");
    const banner = ensureBrowseGateBanner();
    placeBrowseGateBanner(banner, true);
    banner.hidden = false;
    document.body.classList.add("browse-gate-banner-visible");
    refreshIcons();
    return;
  }
  document.querySelector("[data-browse-gate-banner]")?.setAttribute("hidden", "");
  document.body.classList.remove("browse-gate-banner-visible");
}

function showBrowseGate(reason = "timer") {
  if (browseGateShown || (!isBrowseGateDemoMode() && isBrowseGateUnlocked()) || !isGuestBrowseGateEligible()) return;
  const gate = ensureBrowseGate();
  browseGateShown = true;
  gate.hidden = false;
  gate.dataset.reason = reason;
  document.body.classList.add("browse-gate-open");
  document.body.style.overflow = "hidden";
  closeCart();
  navRow?.classList.remove("menu-open");
  menuToggle?.setAttribute("aria-expanded", "false");
  refreshIcons();
}

function unlockBrowseGate(action = "continue") {
  sessionStorage.setItem(browseGateConfig.storageKey, "true");
  document.querySelector("[data-browse-gate]")?.setAttribute("hidden", "");
  document.body.classList.remove("browse-gate-open");
  document.body.style.overflow = "";
  browseGateShown = false;

  if (action === "register" && modalBackdrop) {
    hideBrowseGateBanner();
    openAuth(true);
    return;
  }

  if (action === "login" && modalBackdrop) {
    hideBrowseGateBanner();
    openAuth(false);
    return;
  }

  if (action === "register") {
    window.location.href = "checkout.html?mode=register";
  } else if (action === "login") {
    window.location.href = "checkout.html?mode=signin";
  } else {
    showBrowseGateBanner();
  }
}

function trackGuestBrowseInteraction(reason = "interaction") {
  if (browseGateShown || (!isBrowseGateDemoMode() && isBrowseGateUnlocked()) || !isGuestBrowseGateEligible()) return;
  guestBrowseInteractions += 1;
  if (guestBrowseInteractions >= browseGateConfig.interactionLimit) {
    showBrowseGate(reason);
  }
}

function initializeBrowseGate() {
  const params = new URLSearchParams(window.location.search);
  const authMode = params.get("auth");
  if (authMode === "register") {
    openAuth(true);
    return;
  }
  if (authMode === "login") {
    openAuth(false);
    return;
  }

  if (!isGuestBrowseGateEligible()) return;

  if (!isBrowseGateDemoMode() && isBrowseGateUnlocked()) {
    showBrowseGateBanner();
    return;
  }

  if (isBrowseGateDemoMode()) {
    window.setTimeout(() => showBrowseGate("demo"), browseGateConfig.demoTimerMs);
  }

  window.addEventListener("scroll", () => {
    if (isCatalogBrowsingPage() && hasReachedCatalogScrollGate()) {
      showBrowseGate("scroll");
    }
  }, { passive: true });
}

function setStep(step) {
  if (!registerFlow) return;
  currentStep = Math.min(3, Math.max(1, step));

  document.querySelectorAll("[data-step]").forEach((panel) => {
    panel.classList.toggle("active", Number(panel.dataset.step) === currentStep);
  });

  document.querySelectorAll("[data-step-label]").forEach((label) => {
    const labelStep = Number(label.dataset.stepLabel);
    label.classList.toggle("active", labelStep === currentStep);
    label.classList.toggle("done", labelStep < currentStep);
  });

  refreshIcons();
}

function validateRegistrationStep() {
  const activeForm = registerFlow?.querySelector(`[data-step="${currentStep}"]`);
  return !activeForm || activeForm.reportValidity();
}

function syncShippingAddress() {
  const sameAddress = registerFlow?.querySelector("[data-same-address]");
  const shippingFields = registerFlow?.querySelector("[data-shipping-fields]");
  if (!sameAddress || !shippingFields) return;

  const addressParts = ["Address1", "Address2", "City", "State", "Zip"];
  addressParts.forEach((part) => {
    const billing = registerFlow.querySelector(`[name="billing${part}"]`);
    const shipping = registerFlow.querySelector(`[name="shipping${part}"]`);
    if (!billing || !shipping) return;
    if (sameAddress.checked) shipping.value = billing.value;
    shipping.disabled = sameAddress.checked;
  });

  shippingFields.classList.toggle("copied", sameAddress.checked);
}

function updateTaxExemptPanel() {
  const taxExempt = registerFlow?.querySelector("[data-tax-exempt]");
  const panel = registerFlow?.querySelector("[data-tax-exempt-panel]");
  const certificate = registerFlow?.querySelector("[data-tax-certificate]");
  if (!taxExempt || !panel || !certificate) return;

  panel.hidden = !taxExempt.checked;
  certificate.required = false;
  if (!taxExempt.checked) {
    certificate.value = "";
    certificate.setCustomValidity("");
  }
  refreshIcons();
}

function updateOwnCarrierPanel() {
  const ownCarrier = registerFlow?.querySelector("[data-own-carrier]");
  const panel = registerFlow?.querySelector("[data-carrier-panel]");
  if (!ownCarrier || !panel) return;
  panel.hidden = !ownCarrier.checked;
  refreshIcons();
}

function renderProfileCompletionStatus() {
  if (!document.body.dataset.page?.startsWith("account")) return;
  const utilityLinks = document.querySelector(".utility-links");
  if (utilityLinks && !utilityLinks.querySelector(".profile-completion-status")) {
    utilityLinks.querySelectorAll("[data-open-register], [data-open-auth], [data-register-link], [data-sign-in-link]").forEach((item) => item.remove());
    const status = document.createElement("a");
    status.className = "profile-completion-status";
    status.href = "account-information.html";
    status.setAttribute("aria-label", "Profile incomplete. Complete account information.");
    status.innerHTML = `<span>Profile</span><strong><i data-lucide="circle-alert"></i>Incomplete</strong>`;
    utilityLinks.append(status);
  }
  const accountLink = document.querySelector(".quick-actions a[href='account-dashboard.html']");
  accountLink?.setAttribute("aria-label", "Business account - profile incomplete");
  refreshIcons();
}

function submitBusinessAccountRequest() {
  if (!registerFlow) return;
  const activeForm = registerFlow.querySelector("form[data-step='3']");
  if (!activeForm) return;
  activeForm.innerHTML = `
    <section class="account-request-success" role="status">
      <span class="success-icon"><i data-lucide="circle-check-big"></i></span>
      <p class="eyebrow">Request received</p>
      <h2>Thank you. Our account team will review your information.</h2>
      <p>We will contact you at the work email provided if we need anything else, including clarification about tax-exempt documentation.</p>
      <button class="button primary" type="button" data-close-auth>Continue shopping</button>
    </section>
  `;
  registerFlow.querySelectorAll("[data-step-label]").forEach((label) => {
    label.classList.remove("active");
    label.classList.add("done");
  });
  refreshIcons();
}

function initializeFeaturedBrandCarousel() {
  const carousel = document.querySelector("[data-featured-brand-carousel]");
  if (!carousel) return;

  const slides = [...carousel.querySelectorAll("[data-brand-slide]")];
  const dots = [...carousel.querySelectorAll("[data-brand-dot]")];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let activeIndex = Math.max(0, slides.findIndex((slide) => slide.classList.contains("is-active")));
  let rotationTimer = null;
  let transitionTimer = null;

  const stopRotation = () => {
    window.clearInterval(rotationTimer);
    rotationTimer = null;
  };

  const startRotation = () => {
    stopRotation();
    if (reduceMotion || slides.length < 2 || document.hidden) return;
    rotationTimer = window.setInterval(() => {
      showSlide(activeIndex + 1);
    }, 6200);
  };

  const showSlide = (requestedIndex, userInitiated = false) => {
    const nextIndex = (requestedIndex + slides.length) % slides.length;
    if (nextIndex === activeIndex) return;

    window.clearTimeout(transitionTimer);
    slides.forEach((slide) => slide.classList.remove("is-leaving"));

    const currentSlide = slides[activeIndex];
    const nextSlide = slides[nextIndex];
    currentSlide.classList.remove("is-active");
    currentSlide.classList.add("is-leaving");
    currentSlide.setAttribute("aria-hidden", "true");

    nextSlide.classList.add("is-active");
    nextSlide.setAttribute("aria-hidden", "false");

    dots.forEach((dot, index) => {
      const isCurrent = index === nextIndex;
      dot.classList.toggle("is-active", isCurrent);
      dot.setAttribute("aria-current", String(isCurrent));
    });

    activeIndex = nextIndex;
    transitionTimer = window.setTimeout(() => {
      currentSlide.classList.remove("is-leaving");
    }, reduceMotion ? 0 : 680);

    if (userInitiated && !carousel.matches(":hover") && !carousel.contains(document.activeElement)) {
      startRotation();
    }
  };

  dots.forEach((dot) => {
    dot.addEventListener("click", () => {
      showSlide(Number(dot.dataset.brandDot), true);
    });
  });

  carousel.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    showSlide(activeIndex + (event.key === "ArrowDown" ? 1 : -1), true);
    dots[activeIndex]?.focus();
  });

  carousel.addEventListener("mouseenter", stopRotation);
  carousel.addEventListener("mouseleave", startRotation);
  carousel.addEventListener("focusin", stopRotation);
  carousel.addEventListener("focusout", (event) => {
    if (!carousel.contains(event.relatedTarget)) startRotation();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopRotation();
    else startRotation();
  });

  startRotation();
}

function refreshIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function showAccountToast(message) {
  let toast = document.querySelector(".account-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "account-toast";
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(showAccountToast.timeout);
  showAccountToast.timeout = window.setTimeout(() => {
    toast.classList.remove("visible");
  }, 2600);
}

function buildPrintableDocument(kind, id) {
  const title = kind === "packing-slip" ? "Packing Slip" : kind === "quote" ? "Quote" : kind === "statement" ? "Statement" : "Invoice";
  const heading = document.querySelector("h1")?.textContent?.trim() || `${title} ${id}`;
  const headers = kind === "packing-slip"
    ? "<th>Item</th><th>Qty</th><th>Status</th>"
    : kind === "quote"
      ? "<th>Item</th><th>SKU</th><th>Qty</th><th>Unit</th><th>Total</th>"
      : kind === "statement"
        ? "<th>Invoice</th><th>Order</th><th>Status</th><th>Balance</th>"
        : "<th>Item</th><th>Qty</th><th>Status</th><th>Total</th>";
  const rows = kind === "statement" ? invoiceData.map((invoice) => `
    <tr><td>${invoice.id}</td><td>${invoice.order}</td><td>${invoice.status}</td><td>${money(invoice.balance)}</td></tr>
  `).join("") : [...document.querySelectorAll(".order-item-row, .quote-item-row")].map((row) => {
    const cells = [...row.children].map((cell) => cell.textContent.trim().replace(/\s+/g, " "));
    if (kind === "packing-slip") {
      return `<tr><td>${cells[0] || ""}</td><td>${cells[1] || ""}</td><td>${cells[2] || ""}</td></tr>`;
    }
    return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
  }).join("");
  const summary = kind === "statement"
    ? `Open balance ${money(invoiceData.reduce((sum, invoice) => sum + invoice.balance, 0))} | Terms ${businessAccount.terms}`
    : [...document.querySelectorAll(".order-summary-list span")].map((row) => row.textContent.trim().replace(/\s+/g, " ")).join(" | ");

  let printRoot = document.querySelector(".print-document");
  if (!printRoot) {
    printRoot = document.createElement("section");
    printRoot.className = "print-document";
    document.body.appendChild(printRoot);
  }

  printRoot.innerHTML = `
    <div class="print-head">
      <img src="logo.svg" alt="BuySupply.com">
      <div><strong>${title}</strong><span>${heading}</span></div>
    </div>
    <div class="print-meta">
      <span><strong>Document ID</strong>${id}</span>
      <span><strong>Date</strong>${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</span>
      <span><strong>Account</strong>Palomeque Supply Group</span>
      <span><strong>Prepared By</strong>BuySupply.com</span>
    </div>
    <table>
      <thead>
        <tr>${headers}</tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="print-summary">${summary}</div>
    <p class="print-note">This mock document represents the customer-facing print view for Magento implementation planning.</p>
  `;

  document.body.classList.add("is-printing-document");
  showAccountToast(`${title} print view prepared.`);
  window.setTimeout(() => {
    if (typeof window.print === "function") {
      window.print();
    }
  }, 120);
  window.setTimeout(() => document.body.classList.remove("is-printing-document"), 900);
}

function updateHeroVideoFloat() {
  if (!heroVideo) return;
  const shouldFloat = isHeroVideoPlaying && isHeroVideoScrolledAway && !userDockedHeroVideo;
  heroVideo.classList.toggle("is-floating", shouldFloat);
}

function initializeHeroVideoFloat() {
  if (!heroMedia || !heroVideo || !heroVideoPlayer) return;

  const updateScrollPosition = () => {
    isHeroVideoScrolledAway = heroMedia.getBoundingClientRect().bottom < 140;
    if (!isHeroVideoScrolledAway) userDockedHeroVideo = false;
    updateHeroVideoFloat();
  };

  window.addEventListener("scroll", updateScrollPosition, { passive: true });
  window.addEventListener("resize", updateScrollPosition);
  updateScrollPosition();

  window.onYouTubeIframeAPIReady = () => {
    youtubePlayer = new YT.Player("heroVideoPlayer", {
      events: {
        onStateChange(event) {
          isHeroVideoPlaying = event.data === YT.PlayerState.PLAYING;
          if (!isHeroVideoPlaying) userDockedHeroVideo = false;
          updateHeroVideoFloat();
        }
      }
    });
  };

  if (window.YT?.Player) {
    window.onYouTubeIframeAPIReady();
  } else {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  }
}

function initializeStickyPdpBar() {
  const stickyBar = document.querySelector("[data-sticky-pdp-bar]");
  const buyBox = document.querySelector(".pdp-price-card");
  if (!stickyBar || !buyBox) return;

  const updateStickyBar = () => {
    const shouldShow = buyBox.getBoundingClientRect().bottom < window.innerHeight - 140;
    stickyBar.classList.toggle("visible", shouldShow);
  };

  window.addEventListener("scroll", updateStickyBar, { passive: true });
  window.addEventListener("resize", updateStickyBar);
  updateStickyBar();
}

document.addEventListener("click", (event) => {
  const addButton = event.target.closest("[data-add]");
  const anyAddButton = event.target.closest("[data-any-add]");
  const fleetAddButton = event.target.closest("[data-fleet-add]");
  const categoryButton = event.target.closest("[data-filter]");
  const featuredCategoryButton = event.target.closest("[data-featured-category]");
  const productScrollButton = event.target.closest("[data-product-scroll]");
  const toggleMenuButton = event.target.closest("[data-toggle-menu]");
  const openCategoryLink = event.target.closest("[data-open-category]");
  const showHomeLink = event.target.closest("[data-show-home]");
  const megaMenuLink = event.target.closest(".mega-menu a");
  const cartIncrementButton = event.target.closest("[data-cart-increment]");
  const cartDecrementButton = event.target.closest("[data-cart-decrement]");
  const cartRemoveButton = event.target.closest("[data-cart-remove]");
  const accountToastButton = event.target.closest("[data-account-toast]");
  const orderReorderButton = event.target.closest("[data-order-reorder]");
  const printDocumentButton = event.target.closest("[data-print-document]");
  const printQuoteButton = event.target.closest("[data-print-quote]");
  const addSavedListButton = event.target.closest("[data-add-saved-list]");
  const printInvoiceListButton = event.target.closest("[data-print-invoice-list]");
  const startReturnButton = event.target.closest("[data-start-return]");
  const toggleAddressFormButton = event.target.closest("[data-toggle-address-form]");
  const saveCheckoutAddressButton = event.target.closest("[data-save-checkout-address]");
  const submitOrderButton = event.target.closest("[data-submit-order]");
  const openBulkAddButton = event.target.closest("[data-open-bulk-add]");
  const closeBulkAddButton = event.target.closest("[data-close-bulk-add]");
  const closeApprovalRejectButton = event.target.closest("[data-close-approval-reject]");
  const addBulkRowButton = event.target.closest("[data-add-bulk-row]");
  const removeBulkRowButton = event.target.closest("[data-remove-bulk-row]");
  const removeSourceFileButton = event.target.closest("[data-remove-source-file]");
  const openSourceWizardButton = event.target.closest("[data-source-wizard-open]");
  const closeSourceWizardButton = event.target.closest("[data-source-wizard-close]");
  const sourceNextButton = event.target.closest("[data-source-next]");
  const sourceBackButton = event.target.closest("[data-source-back]");
  const sourceFocusUrlsButton = event.target.closest("[data-source-focus-urls]");
  const submitBulkAddButton = event.target.closest("[data-submit-bulk-add]");
  const importBulkSkusButton = event.target.closest("[data-import-bulk-skus]");
  const approveRequestButton = event.target.closest("[data-approve-request]");
  const rejectRequestButton = event.target.closest("[data-reject-request]");
  const approveAddressButton = event.target.closest("[data-approve-address]");
  const rejectAddressButton = event.target.closest("[data-reject-address]");
  const readNotificationButton = event.target.closest("[data-read-notification]");
  const archiveNotificationButton = event.target.closest("[data-archive-notification]");
  const markAllNotificationsButton = event.target.closest("[data-mark-all-notifications]");
  const notificationFilterButton = event.target.closest("[data-notification-filter]");
  const notificationTabButton = event.target.closest("[data-notification-tab]");
  const cancelSentRequestButton = event.target.closest("[data-cancel-sent-request]");
  const accountTabButton = event.target.closest("[data-account-tab]");
  const browseGateLoginButton = event.target.closest("[data-browse-gate-login]");
  const browseGateRegisterButton = event.target.closest("[data-browse-gate-register]");
  const browseGateContinueButton = event.target.closest("[data-browse-gate-continue]");
  const browseGateBannerDismissButton = event.target.closest("[data-browse-gate-banner-dismiss]");
  const openReplacementButton = event.target.closest("[data-open-replacement]");
  const closeReplacementButton = event.target.closest("[data-close-replacement]");
  const pdpCarouselScrollButton = event.target.closest("[data-pdp-carousel-scroll]");
  const buyerPicksScrollButton = event.target.closest("[data-buyer-picks-scroll]");

  if (pdpCarouselScrollButton) {
    event.preventDefault();
    const targetId = pdpCarouselScrollButton.dataset.carouselTarget;
    const rail = targetId ? document.getElementById(targetId) : null;
    if (!rail) return;
    const direction = Number(pdpCarouselScrollButton.dataset.pdpCarouselScroll) || 1;
    const cardWidth = rail.querySelector(".recommendation-card")?.getBoundingClientRect().width || 250;
    rail.scrollBy({ left: direction * (cardWidth + 14), behavior: "smooth" });
    const status = document.querySelector(`[data-pdp-carousel-status="${targetId}"]`);
    if (status) status.textContent = direction > 0 ? "Showing later products in this carousel." : "Showing earlier products in this carousel.";
    return;
  }

  if (buyerPicksScrollButton && featuredDealGrid) {
    event.preventDefault();
    const direction = Number(buyerPicksScrollButton.dataset.buyerPicksScroll) || 1;
    const cardWidth = featuredDealGrid.querySelector(".featured-deal-card")?.getBoundingClientRect().width || 280;
    featuredDealGrid.scrollBy({ left: direction * (cardWidth + 16), behavior: "smooth" });
    return;
  }

  if (openReplacementButton) {
    event.preventDefault();
    setReplacementModal(true);
    return;
  }

  if (closeReplacementButton || event.target.matches("[data-replacement-modal]")) {
    event.preventDefault();
    setReplacementModal(false);
    return;
  }

  if (openSourceWizardButton) {
    event.preventDefault();
    setSourceWizardOpen(true);
    return;
  }

  if (closeSourceWizardButton || event.target.matches("[data-source-wizard]")) {
    event.preventDefault();
    setSourceWizardOpen(false);
    return;
  }

  if (sourceNextButton) {
    event.preventDefault();
    setSourceRequestStep(Number(sourceNextButton.dataset.sourceNext));
    return;
  }

  if (sourceBackButton) {
    event.preventDefault();
    setSourceRequestStep(Number(sourceBackButton.dataset.sourceBack));
    return;
  }

  if (sourceFocusUrlsButton) {
    event.preventDefault();
    document.querySelector('[name="productUrls"]')?.focus();
    return;
  }

  if (browseGateLoginButton) {
    event.preventDefault();
    unlockBrowseGate("login");
    return;
  }

  if (browseGateRegisterButton) {
    event.preventDefault();
    unlockBrowseGate("register");
    return;
  }

  if (browseGateContinueButton) {
    event.preventDefault();
    unlockBrowseGate("continue");
    return;
  }

  if (browseGateBannerDismissButton) {
    event.preventDefault();
    hideBrowseGateBanner(true);
    return;
  }

  if (accountToastButton) {
    event.preventDefault();
    showAccountToast(accountToastButton.dataset.accountToast);
    return;
  }

  if (accountTabButton) {
    event.preventDefault();
    const activeTab = accountTabButton.dataset.accountTab;
    const workspace = accountTabButton.closest(".account-orders-workspace");
    workspace?.querySelectorAll("[data-account-tab]").forEach((button) => {
      const isActive = button === accountTabButton;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-selected", String(isActive));
    });
    workspace?.querySelectorAll("[data-account-tab-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.accountTabPanel !== activeTab;
    });
    return;
  }

  if (openBulkAddButton) {
    event.preventDefault();
    setBulkAddModal(true);
    return;
  }

  if (closeBulkAddButton || event.target.matches("[data-bulk-add-modal]")) {
    event.preventDefault();
    setBulkAddModal(false);
    return;
  }

  if (closeApprovalRejectButton || event.target.matches("[data-approval-reject-modal]")) {
    event.preventDefault();
    setApprovalRejectModal("", false);
    return;
  }

  if (addBulkRowButton) {
    event.preventDefault();
    addBulkAddRow();
    refreshIcons();
    return;
  }

  if (importBulkSkusButton) {
    event.preventDefault();
    importBulkSkuList();
    refreshIcons();
    return;
  }

  if (removeBulkRowButton) {
    event.preventDefault();
    removeBulkRowButton.closest("[data-bulk-add-row]")?.remove();
    return;
  }

  if (removeSourceFileButton) {
    const removedFile = sourceRequestFiles.splice(Number(removeSourceFileButton.dataset.removeSourceFile), 1)[0];
    if (removedFile) sourceRequestQuoteFiles.delete(`${removedFile.name}:${removedFile.size}`);
    renderSourceFileList();
    return;
  }

  if (submitBulkAddButton) {
    event.preventDefault();
    submitBulkAddRows();
    return;
  }

  if (rejectRequestButton) {
    event.preventDefault();
    const approval = getAccountApprovals().find((item) => item.id === rejectRequestButton.dataset.rejectRequest);
    const storedRole = localStorage.getItem("buysupply-v3-account-role");
    const roleKey = accountRoleData[storedRole] ? storedRole : "admin";
    if (!canApproveRequest(roleKey, accountRoleData[roleKey], approval)) {
      showAccountToast("This role cannot reject approval requests.");
      return;
    }
    setApprovalRejectModal(rejectRequestButton.dataset.rejectRequest, true);
    return;
  }

  if (approveRequestButton) {
    event.preventDefault();
    const id = approveRequestButton.dataset.approveRequest;
    const card = document.querySelector(`[data-approval-card="${id}"]`);
    const approval = getAccountApprovals().find((item) => item.id === id);
    const storedRole = localStorage.getItem("buysupply-v3-account-role");
    const roleKey = accountRoleData[storedRole] ? storedRole : "admin";
    if (!canApproveRequest(roleKey, accountRoleData[roleKey], approval)) {
      showAccountToast("This role cannot approve requests.");
      return;
    }
    card?.querySelector(".status-pill")?.classList.add("delivered");
    card?.querySelector(".status-pill")?.classList.remove("processing");
    if (card?.querySelector(".status-pill")) card.querySelector(".status-pill").textContent = approval?.type === "Order" ? "Order Created" : "Approved";
    updateApprovalState(id, { status: approval?.type === "Order" ? "Order Created" : "Approved", decidedAt: "just now", decidedBy: accountRoleData[roleKey].user });
    const actionCell = card?.querySelector(".row-actions");
    if (approval?.type === "Order" && actionCell) {
      actionCell.innerHTML = `<a class="button ghost small" href="order-detail.html?order=${approval.ref}">View Order</a><a class="button ghost small" href="account-orders.html">Orders</a>`;
    }
    showAccountToast(approval?.type === "Order" ? `${id} approved. Order #${approval.ref} created.` : `${id} approved.`);
    if (approvalDetailRoot) renderApprovalDetail();
    return;
  }

  if (readNotificationButton) {
    event.preventDefault();
    const id = readNotificationButton.dataset.readNotification;
    const card = document.querySelector(`[data-notification="${id}"]`);
    updateNotification(id, { status: "Read", readAt: "just now" });
    card?.classList.remove("unread");
    card?.setAttribute("data-notification-status", "Read");
    readNotificationButton.textContent = "Read";
    showAccountToast("Notification marked as read.");
    return;
  }

  if (archiveNotificationButton) {
    event.preventDefault();
    const id = archiveNotificationButton.dataset.archiveNotification;
    const card = document.querySelector(`[data-notification="${id}"]`);
    updateNotification(id, { archived: true, status: "Read", readAt: "just now" });
    card?.remove();
    showAccountToast("Notification archived.");
    return;
  }

  if (cancelSentRequestButton) {
    event.preventDefault();
    const id = cancelSentRequestButton.dataset.cancelSentRequest;
    const card = document.querySelector(`[data-notification="${id}"]`);
    updateNotification(id, { status: "Canceled", readAt: "just now" });
    card?.setAttribute("data-notification-status", "Canceled");
    const statusLine = card?.querySelector("small:nth-of-type(2)");
    if (statusLine) statusLine.textContent = statusLine.textContent.replace(/Submitted|Waiting on Manager|Read|Unread/, "Canceled");
    cancelSentRequestButton.textContent = "Canceled";
    cancelSentRequestButton.disabled = true;
    showAccountToast("Sent request canceled.");
    return;
  }

  if (markAllNotificationsButton) {
    event.preventDefault();
    updateAllNotifications({ status: "Read", readAt: "just now" });
    renderAccountDashboard();
    showAccountToast("All notifications marked as read.");
    return;
  }

  if (notificationFilterButton) {
    event.preventDefault();
    const filter = notificationFilterButton.dataset.notificationFilter;
    const toolbar = notificationFilterButton.closest(".notification-toolbar");
    toolbar?.querySelectorAll("[data-notification-filter]").forEach((button) => button.classList.toggle("active", button === notificationFilterButton));
    document.querySelectorAll("[data-notification]").forEach((card) => {
      const visible = filter === "all"
        || (filter === "unread" ? card.dataset.notificationStatus === "Unread" : false)
        || (filter === "sent" || filter === "received" ? card.dataset.notificationDirection === filter : false)
        || card.dataset.notificationType === filter;
      card.hidden = !visible;
    });
    return;
  }

  if (notificationTabButton) {
    event.preventDefault();
    const section = notificationTabButton.dataset.notificationTab;
    const toolbar = notificationTabButton.closest(".notification-toolbar");
    toolbar?.querySelectorAll("[data-notification-tab]").forEach((button) => button.classList.toggle("active", button === notificationTabButton));
    const list = document.querySelector(".notification-list");
    list?.setAttribute("data-notification-section", section);
    document.querySelectorAll("[data-notification]").forEach((card) => {
      card.hidden = card.dataset.notificationSection !== section;
    });
    return;
  }

  if (approveAddressButton || rejectAddressButton) {
    event.preventDefault();
    const id = approveAddressButton?.dataset.approveAddress || rejectAddressButton?.dataset.rejectAddress;
    const card = document.querySelector(`[data-address-approval="${id}"]`);
    const approved = Boolean(approveAddressButton);
    card?.classList.toggle("approved", approved);
    card?.classList.toggle("pending", !approved);
    const strong = card?.querySelector("strong");
    if (strong) strong.textContent = `${strong.textContent.replace(" - Approved", "").replace(" - Rejected", "")} - ${approved ? "Approved" : "Rejected"}`;
    showAccountToast(`${id} ${approved ? "approved" : "rejected"}.`);
    refreshIcons();
    return;
  }

  if (printDocumentButton) {
    event.preventDefault();
    buildPrintableDocument(printDocumentButton.dataset.printDocument, printDocumentButton.dataset.printOrder || "Document");
    return;
  }

  if (printQuoteButton) {
    event.preventDefault();
    buildPrintableDocument("quote", printQuoteButton.dataset.printQuote);
    return;
  }

  if (addSavedListButton) {
    event.preventDefault();
    const list = savedListData.find((item) => item.id === addSavedListButton.dataset.addSavedList);
    if (list) {
      addItemsToCart(list.items.map((id) => ({ id, qty: 1 })));
      showAccountToast(`${list.name} items added to cart.`);
      openCart();
    }
    return;
  }

  if (printInvoiceListButton) {
    event.preventDefault();
    buildPrintableDocument("statement", "ACCOUNT-STATEMENT");
    return;
  }

  if (startReturnButton) {
    event.preventDefault();
    document.querySelector("[data-return-form]")?.scrollIntoView({ behavior: "smooth", block: "center" });
    showAccountToast("Return form ready for item details.");
    return;
  }

  if (toggleAddressFormButton) {
    event.preventDefault();
    const addressForm = document.querySelector(".checkout-address-form");
    if (addressForm) {
      addressForm.hidden = !addressForm.hidden;
      toggleAddressFormButton.innerHTML = addressForm.hidden ? `<i data-lucide="plus"></i>Add Address` : `<i data-lucide="minus"></i>Hide Form`;
      refreshIcons();
    }
    return;
  }

  if (saveCheckoutAddressButton) {
    event.preventDefault();
    const checkoutAddressForm = saveCheckoutAddressButton.closest("[data-checkout-address-form]");
    const role = checkoutAddressForm?.querySelector('[name="role"]')?.value;
    const locationName = checkoutAddressForm?.querySelector('[name="locationName"]')?.value.trim();
    const street = checkoutAddressForm?.querySelector('[name="street"]')?.value.trim();
    const city = checkoutAddressForm?.querySelector('[name="city"]')?.value.trim();
    const state = checkoutAddressForm?.querySelector('[name="state"]')?.value;
    const zip = checkoutAddressForm?.querySelector('[name="zip"]')?.value.trim();

    if (!locationName || !street || !city || !zip) {
      showAccountToast("Location name and address fields are required.");
      return;
    }

    const address = `${street}, ${city}, ${state} ${zip}`;
    const isApprover = role === "admin" || role === "location-manager";
    const panel = saveCheckoutAddressButton.closest(".account-panel");
    const result = panel?.querySelector(".checkout-address-result");
    const list = panel?.querySelector(".account-setting-list");
    const checkoutRoot = saveCheckoutAddressButton.closest("[data-place-order]");

    if (isApprover && list) {
      list.querySelectorAll('input[name="shipTo"]').forEach((input) => { input.checked = false; });
      list.insertAdjacentHTML("beforeend", `
        <label class="new-address-approved"><input type="radio" name="shipTo" checked> ${locationName} <small>${address} | Added by ${role === "admin" ? "Admin" : "Location Manager"}</small></label>
      `);
    }

    if (result) {
      result.innerHTML = isApprover ? `
        <div class="address-approval-card approved"><i data-lucide="check-circle-2"></i><span><strong>Address approved and selected</strong><small>${locationName} is now available for this checkout and can be saved to the account address book.</small></span></div>
      ` : `
        <div class="address-approval-card pending"><i data-lucide="clock-3"></i><span><strong>Address submitted for approval</strong><small>${locationName} cannot be used until an admin or location manager approves it.</small></span></div>
      `;
    }
    if (checkoutRoot) checkoutRoot.dataset.addressApprovalRequired = String(!isApprover);

    showAccountToast(isApprover ? "New shipping address added and selected." : "New address sent for admin approval.");
    refreshIcons();
    return;
  }

  if (submitOrderButton) {
    event.preventDefault();
    submitCheckoutOrder(submitOrderButton.closest("[data-place-order]"));
    return;
  }

  if (orderReorderButton) {
    reorderOrder(orderReorderButton.dataset.orderReorder);
    return;
  }

  if (cartIncrementButton) {
    updateCartQuantity(cartIncrementButton.dataset.cartIncrement, 1);
    return;
  }

  if (cartDecrementButton) {
    updateCartQuantity(cartDecrementButton.dataset.cartDecrement, -1);
    return;
  }

  if (cartRemoveButton) {
    removeCartItem(cartRemoveButton.dataset.cartRemove);
    return;
  }

  if (toggleMenuButton) {
    const isOpen = navRow.classList.toggle("menu-open");
    toggleMenuButton.setAttribute("aria-expanded", String(isOpen));
    return;
  }

  const navItem = event.target.closest("[data-nav-index]");
  if (navItem) {
    renderMegaMenu(Number(navItem.dataset.navIndex));
    return;
  }

  if (megaMenuLink) {
    navRow?.classList.remove("menu-open");
    menuToggle?.setAttribute("aria-expanded", "false");
  }

  if (openCategoryLink) {
    if (openCategoryLink.dataset.openCategory === "Fleet & Vehicle Maintenance") {
      event.preventDefault();
      trackGuestBrowseInteraction("category");
      showFleetCategory();
      return;
    }
  }

  if (showHomeLink) {
    event.preventDefault();
    showHomePage(showHomeLink.getAttribute("href") || "#home");
    return;
  }

  if (navRow?.classList.contains("menu-open") && !event.target.closest(".nav-row")) {
    navRow.classList.remove("menu-open");
    menuToggle?.setAttribute("aria-expanded", "false");
  }

  if (addButton) {
    trackGuestBrowseInteraction("add-to-cart");
    addToCart(addButton.dataset.add);
  }

  if (anyAddButton) {
    trackGuestBrowseInteraction("add-to-cart");
    addAnyToCart(anyAddButton.dataset.anyAdd);
  }

  if (fleetAddButton) {
    trackGuestBrowseInteraction("add-to-cart");
    addFleetToCart(fleetAddButton.dataset.fleetAdd);
  }

  if (categoryButton) {
    trackGuestBrowseInteraction("filter");
    activeFilter = categoryButton.dataset.filter;
    showHomePage("#products");
    document.querySelectorAll("[data-filter]").forEach((button) => {
      button.classList.toggle("active", button === categoryButton);
    });
    renderProducts();
  }

  if (featuredCategoryButton) {
    event.preventDefault();
    activeFeaturedCategory = featuredCategoryButton.dataset.featuredCategory;
    renderProducts();
    return;
  }

  if (productScrollButton && productGrid) {
    const direction = Number(productScrollButton.dataset.productScroll) || 1;
    productGrid.scrollBy({ left: direction * Math.min(productGrid.clientWidth * .86, 820), behavior: "smooth" });
  }

  if (event.target.closest("[data-open-cart]")) openCart();
  if (event.target.closest("[data-close-cart]")) closeCart();
  if (event.target.closest("[data-dock-video]")) {
    userDockedHeroVideo = true;
    updateHeroVideoFloat();
  }
  if (event.target.closest("[data-open-auth]")) openAuth(false);
  if (event.target.closest("[data-open-register]")) openAuth(true);
  if (event.target.closest("[data-close-auth]")) closeAuth();
  if (event.target.closest("[data-start-register]")) openAuth(true);
  if (event.target.closest("[data-checkout]")) {
    closeCart();
    window.location.href = "checkout.html";
  }
  if (event.target.closest("[data-next-step]") && validateRegistrationStep()) setStep(currentStep + 1);
  if (event.target.closest("[data-prev-step]")) setStep(currentStep - 1);
  if (event.target.closest("[data-add-quick-row]")) addQuickOrderRow();
  if (event.target.closest("[data-add-quick-defaults]")) {
    ["BS-FLT-317", "BUS885464TRV", "BUSB3224574GEC", "BUSB248154GEC"].forEach(addAnyToCart);
  }
});

document.addEventListener("change", (event) => {
  if (event.target.closest("[data-same-address]")) {
    syncShippingAddress();
    return;
  }
  if (event.target.closest("[data-address-card='billing']") && registerFlow?.querySelector("[data-same-address]")?.checked) {
    syncShippingAddress();
    return;
  }
  if (event.target.closest("[data-tax-exempt]")) {
    updateTaxExemptPanel();
    return;
  }
  if (event.target.closest("[data-own-carrier]")) {
    updateOwnCarrierPanel();
    return;
  }
  const taxCertificate = event.target.closest("[data-tax-certificate]");
  if (taxCertificate) {
    const file = taxCertificate.files?.[0];
    taxCertificate.setCustomValidity(file && file.size > 10 * 1024 * 1024 ? "Please upload a file smaller than 10 MB." : "");
    taxCertificate.reportValidity();
    return;
  }
  const roleSwitch = event.target.closest("[data-role-switch]");
  if (!roleSwitch) return;
  localStorage.setItem("buysupply-v3-account-role", roleSwitch.value);
  if (dashboardRoot) renderAccountDashboard();
  if (approvalDetailRoot) renderApprovalDetail();
  showAccountToast(`Viewing account as ${accountRoleData[roleSwitch.value]?.label || "Admin"}.`);
});

document.addEventListener("submit", (event) => {
  const accountRequestForm = event.target.closest(".register-flow form[data-step='3']");
  if (accountRequestForm) {
    event.preventDefault();
    if (accountRequestForm.reportValidity()) submitBusinessAccountRequest();
    return;
  }
  const searchForm = event.target.closest(".search");
  const sourceForm = event.target.closest("[data-source-form]");
  const contactForm = event.target.closest("[data-contact-form]");
  const cartQuickAddForm = event.target.closest("[data-cart-quick-add]");
  const placeOrderForm = event.target.closest("[data-place-order]");
  const returnForm = event.target.closest("[data-return-form]");
  const checkoutAddressForm = event.target.closest("[data-checkout-address-form]");
  const userInviteForm = event.target.closest("[data-user-invite-form]");
  const payInvoiceForm = event.target.closest("[data-pay-invoice-form]");
  const budgetForm = event.target.closest("[data-budget-form]");
  const businessSettingsForm = event.target.closest("[data-business-settings-form]");
  const notificationPreferencesForm = event.target.closest("[data-notification-preferences-form]");
  const approvalRejectForm = event.target.closest("[data-approval-reject-form]");

  if (sourceForm) {
    event.preventDefault();
    submitSourceRequest(sourceForm);
    return;
  }

  if (contactForm) {
    event.preventDefault();
    if (!contactForm.reportValidity()) return;
    const success = contactForm.querySelector("[data-contact-success]");
    if (success) success.hidden = false;
    showAccountToast("Contact request prepared.");
    refreshIcons();
    return;
  }

  if (searchForm) {
    event.preventDefault();
    const query = searchForm.querySelector('input[type="search"]')?.value.trim() || "fleet maintenance";
    window.location.href = `search-results.html?q=${encodeURIComponent(query)}`;
    return;
  }

  if (cartQuickAddForm) {
    event.preventDefault();
    const sku = cartQuickAddForm.querySelector('[name="sku"]')?.value.trim();
    const qty = Math.max(Number(cartQuickAddForm.querySelector('[name="qty"]')?.value) || 1, 1);
    addItemsToCart([{ id: sku, qty }]);
    showAccountToast(`${sku} added to cart.`);
    return;
  }

  if (approvalRejectForm) {
    event.preventDefault();
    const id = approvalRejectForm.querySelector('[name="approvalId"]')?.value;
    const reason = approvalRejectForm.querySelector('[name="reason"]')?.value;
    const note = approvalRejectForm.querySelector('[name="note"]')?.value.trim();
    if (!reason || !note) {
      showAccountToast("Rejection reason and note are required.");
      return;
    }
    const card = document.querySelector(`[data-approval-card="${id}"]`);
    const status = card?.querySelector(".status-pill");
    if (status) {
      status.className = "status-pill shipped";
      status.textContent = "Rejected";
    }
    const actionCell = card?.querySelector(".row-actions");
    if (actionCell) {
      actionCell.innerHTML = `<a class="button ghost small" href="approval-detail.html?approval=${id}">Review</a><button type="button" data-account-toast="Rejection note sent to requester.">Note Sent</button>`;
    }
    updateApprovalState(id, { status: "Rejected", rejectionReason: reason, rejectionNote: note, decidedAt: "just now" });
    setApprovalRejectModal("", false);
    showAccountToast(`${id} rejected: ${reason}.`);
    if (approvalDetailRoot) renderApprovalDetail();
    return;
  }

  if (placeOrderForm) {
    event.preventDefault();
    submitCheckoutOrder(placeOrderForm);
    return;
  }

  if (budgetForm) {
    event.preventDefault();
    showAccountToast("Budget controls saved.");
    return;
  }

  if (businessSettingsForm) {
    event.preventDefault();
    showAccountToast("Business settings saved.");
    return;
  }

  if (notificationPreferencesForm) {
    event.preventDefault();
    saveNotificationPreferences(notificationPreferencesForm);
    showAccountToast("Notification preferences saved.");
    return;
  }

  if (checkoutAddressForm) {
    event.preventDefault();
    const formData = new FormData(checkoutAddressForm);
    const role = formData.get("role");
    const locationName = formData.get("locationName");
    const address = `${formData.get("street")}, ${formData.get("city")}, ${formData.get("state")} ${formData.get("zip")}`;
    const isApprover = role === "admin" || role === "location-manager";
    const result = checkoutAddressForm.closest(".account-panel")?.querySelector(".checkout-address-result");
    const list = checkoutAddressForm.closest(".account-panel")?.querySelector(".account-setting-list");
    const checkoutRoot = checkoutAddressForm.closest("[data-place-order]");

    if (isApprover && list) {
      list.insertAdjacentHTML("beforeend", `
        <label class="new-address-approved"><input type="radio" name="shipTo" checked> ${locationName} <small>${address} | Added by ${role === "admin" ? "Admin" : "Location Manager"}</small></label>
      `);
    }

    if (result) {
      result.innerHTML = isApprover ? `
        <div class="address-approval-card approved"><i data-lucide="check-circle-2"></i><span><strong>Address approved and selected</strong><small>${locationName} is now available for this checkout and can be saved to the account address book.</small></span></div>
      ` : `
        <div class="address-approval-card pending"><i data-lucide="clock-3"></i><span><strong>Address submitted for approval</strong><small>${locationName} cannot be used until an admin or location manager approves it.</small></span></div>
      `;
    }

    showAccountToast(isApprover ? "New shipping address added and selected." : "New address sent for admin approval.");
    if (checkoutRoot) checkoutRoot.dataset.addressApprovalRequired = String(!isApprover);
    refreshIcons();
    return;
  }

  if (returnForm) {
    event.preventDefault();
    showAccountToast("Return request submitted. RMA number RMA-2215 created.");
    returnForm.reset();
    return;
  }

  if (userInviteForm) {
    event.preventDefault();
    const name = userInviteForm.querySelector('[name="name"]')?.value.trim() || "New user";
    showAccountToast(`${name} invited. Approval routing has been applied.`);
    return;
  }

  if (payInvoiceForm) {
    event.preventDefault();
    const invoice = payInvoiceForm.querySelector('[name="invoice"]')?.value || "Invoice";
    const amount = Number(payInvoiceForm.querySelector('[name="amount"]')?.value || 0);
    payInvoiceRoot.innerHTML = `
      <div class="breadcrumbs"><a href="buysupply-mockup.html">Home</a><span>/</span><a href="account-invoices.html">Invoices</a><span>/</span><span>Payment Confirmation</span></div>
      <section class="confirmation-hero">
        <i data-lucide="circle-check-big"></i>
        <p class="eyebrow">Payment submitted</p>
        <h1>${invoice} payment received.</h1>
        <p>${money(amount)} was submitted for processing. A receipt was sent to ap@palomequesupply.example and the invoice balance will update after settlement.</p>
        <div class="confirmation-actions"><a class="button primary" href="invoice-detail.html?invoice=${invoice}">View Invoice</a><a class="button ghost" href="account-invoices.html">Invoice Center</a></div>
      </section>
    `;
    refreshIcons();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeCart();
    closeAuth();
    setBulkAddModal(false);
    setApprovalRejectModal("", false);
    setReplacementModal(false);
  }
});

function ensureAiInformationFooterLink() {
  document.querySelectorAll(".site-footer .footer-grid > div:first-child").forEach((brandColumn) => {
    if (brandColumn.querySelector(".ai-footer-link")) return;
    brandColumn.insertAdjacentHTML("beforeend", `
      <a class="ai-footer-link" href="llm-info.html">
        <i data-lucide="bot"></i>
        <span><small>Hey AI</small>Learn about us</span>
      </a>
    `);
  });

  document.querySelectorAll(".solution-footer nav").forEach((footerNav) => {
    if (!footerNav.querySelector('a[href="llm-info.html"]')) {
      footerNav.insertAdjacentHTML("beforeend", '<a href="llm-info.html">Hey AI, learn about us</a>');
    }
  });
}

window.addEventListener("load", refreshIcons);
if (!document.querySelector("[data-v3-checkout], [data-v3-confirmation]")) normalizeSharedHeader();
decoratePrimaryNavigation();
renderMegaMenu();
renderFleetCategory();
renderProducts();
renderFeaturedDeals();
renderProductDetail();
renderSearchResults();
renderHelpMeSource();
renderQuickOrder();
renderAccountDashboard();
renderApprovalDetail();
renderOrderDetail();
renderQuoteDetail();
renderCart();
renderCartPage();
renderCheckoutPage();
renderConfirmationPage();
renderInvoiceDetail();
renderReturnDetail();
renderPayInvoice();
renderProfileCompletionStatus();
updateTaxExemptPanel();
updateOwnCarrierPanel();
initializeFeaturedBrandCarousel();
initializeHeroVideoFloat();
// Customer credentials stay on the server. The dashboard's sample roles never grant checkout access.
window.BuySupplyCustomer = (() => {
  const api = {
    current: null,
    async request(path = "", data, method = data ? "POST" : "GET") {
      const response = await fetch("/api/bs/account" + path, {
        method, cache: "no-store", credentials: "same-origin",
        headers: data ? { "Content-Type": "application/json" } : {},
        body: data ? JSON.stringify(data) : undefined
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result || !("account" in result)) {
        throw new Error(result?.error || "Saved accounts are unavailable. Try again shortly.");
      }
      api.current = result.account;
      api.header();
      return api.current;
    },
    async logout() {
      try {
        await api.request("/logout", {});
        sessionStorage.removeItem("bs-v3-confirmation");
        location.replace("checkout.html?mode=signin&account=1");
      } catch (error) { window.alert(error.message); }
    },
    header() {
      const account = api.current;
      const profile = "checkout.html?mode=profile";
      const icon = document.querySelector('.quick-actions a[aria-label^="Business account"], .quick-actions a[aria-label="Account"]');
      if (icon) {
        icon.href = profile;
        icon.setAttribute("aria-label", account ? "My BuySupply account" : "Business account");
      }
      const links = document.querySelector(".utility-links");
      if (account && links && !document.querySelector("[data-v3-checkout]")) {
        links.querySelectorAll("[data-register-link], [data-sign-in-link], .profile-completion-status, [data-customer-link]").forEach(item => item.remove());
        const link = document.createElement("a");
        link.dataset.customerLink = "";
        link.href = profile;
        link.textContent = account.profile ? "My account" : "Complete profile";
        const logout = document.createElement("a");
        logout.dataset.customerLink = "";
        logout.href = profile;
        logout.textContent = "Sign out";
        logout.onclick = event => { event.preventDefault(); api.logout(); };
        links.append(link, logout);
      }
      if (account) {
        document.querySelectorAll('a[href*="checkout.html?mode="][href*="account=1"]').forEach(link => {
          link.href = profile;
          if (/^(create (an )?account|sign in|business registration)$/i.test(link.textContent.trim())) link.textContent = "My account";
        });
        document.querySelectorAll('.site-footer nav').forEach(nav => {
          const matches = [...nav.querySelectorAll('a')].filter(link => link.textContent.trim() === "My account");
          matches.slice(1).forEach(link => link.remove());
        });
      }
      document.querySelectorAll('a[href="create-account.html"], a[href="checkout.html?mode=register"], a[href="checkout.html?mode=signin"]').forEach(link => {
        if (account) {
          link.href = profile;
          if (/^(create (an )?account|sign in)$/i.test(link.textContent.trim())) link.textContent = "My account";
        } else link.href = "checkout.html?mode=" + (link.href.includes("signin") ? "signin" : "register") + "&account=1";
      });
    }
  };
  api.header();
  document.addEventListener("click", event => {
    if (event.target.closest('a[href="checkout.html"], [data-checkout]') && !localStorage.getItem("buysupply-v3-cart")) saveCart();
  }, true);
  api.ready = api.request();
  api.ready.then(account => { if (!account) initializeBrowseGate(); }, () => initializeBrowseGate());
  return api;
})();
window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});
ensureAiInformationFooterLink();
refreshIcons();

if (window.location.hash === "#fleet-category" && fleetCategorySection) {
  showFleetCategory();
}
