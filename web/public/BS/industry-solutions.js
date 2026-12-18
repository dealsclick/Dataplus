const industrySolutions = {
  warehouse: {
    title: "Warehouse & Logistics",
    kicker: "Distribution, storage, and fulfillment",
    headline: "Keep every aisle, dock, and order moving.",
    description: "Build a safer, faster operation with storage, material handling, packaging, safety, and facility supplies selected around the way your warehouse works.",
    image: "assets/industries/warehouse-hero-v3.png",
    alt: "Warehouse aisle with organized inventory and material handling equipment",
    accent: "#d3682f",
    categories: [
      ["Storage & Material Handling", "Shelving, bins, pallet equipment, carts, and lifting solutions.", "warehouse", "warehouse"],
      ["Packaging & Shipping", "Boxes, tape, stretch wrap, labels, scales, and packing equipment.", "package-check", "packaging"],
      ["Safety & Security", "PPE, barriers, floor safety, spill control, and facility protection.", "shield-check", "safety"],
      ["Cleaning & Maintenance", "Floor care, waste handling, cleaning tools, and everyday consumables.", "sparkles", "cleaning"],
      ["Tools & Test Equipment", "Tools, storage, measurement, and repair essentials for uptime.", "wrench", "tools"],
      ["Lighting & Electrical", "Dock lights, facility lighting, batteries, cords, and electrical supplies.", "lightbulb", "lighting"]
    ],
    spaces: [
      ["Inventory zones", "Racking, shelving, bins, labels, and stock-control supplies.", "boxes"],
      ["Loading docks", "Dock plates, bumpers, restraints, lighting, and traffic controls.", "truck"],
      ["Pack & ship", "Workstations, cartons, tape, stretch wrap, scales, and labels.", "package-open"],
      ["Tool crib", "Secure storage, workbenches, hand tools, and replenishment supplies.", "hammer"],
      ["Facility care", "Floor equipment, trash handling, spill response, and maintenance.", "spray-can"],
      ["Team spaces", "Breakroom, restroom, office, and safety-station essentials.", "users" ]
    ],
    priorities: ["Improve material flow from receiving to shipment", "Reduce picking friction with organized storage", "Keep safety and facility supplies ready to reorder"]
  },
  manufacturing: {
    title: "Manufacturing",
    kicker: "Production and plant operations",
    headline: "Supply the floor. Protect uptime. Support every shift.",
    description: "Equip production, assembly, maintenance, quality, and storage teams with the tools and workplace supplies they need to keep work moving.",
    image: "assets/industries/manufacturing-v2.png",
    alt: "Precision manufacturing equipment in a modern production facility",
    accent: "#b84933",
    categories: [
      ["Tools & Test Equipment", "Hand tools, power tools, measurement, diagnostics, and tool storage.", "wrench", "tools"],
      ["Motors & Power Transmission", "Motors, bearings, belts, couplings, and drive components.", "cog", "motors"],
      ["Material Handling", "Lift tables, hoists, conveyors, carts, and production movement.", "forklift", "material handling"],
      ["Safety & Security", "PPE, machine guarding, lockout, eyewash, and floor safety.", "hard-hat", "safety"],
      ["Building Materials & Fasteners", "Fasteners, raw materials, adhesives, and repair hardware.", "nut", "fasteners"],
      ["Janitorial & Maintenance", "Absorbents, chemicals, floor care, waste, and plant upkeep.", "sparkles", "cleaning"]
    ],
    spaces: [
      ["Production floor", "Workstations, mats, fans, guarding, and mobile material handling.", "factory"],
      ["Assembly cells", "Benches, bins, tools, lighting, seating, and ergonomic supplies.", "workflow"],
      ["Maintenance shop", "Tool storage, repair parts, lubricants, and diagnostics.", "settings"],
      ["Quality lab", "Measurement, testing, lab storage, and controlled work surfaces.", "flask-conical"],
      ["Parts storage", "Shelving, cabinets, bins, labels, and secure inventory control.", "archive"],
      ["Employee areas", "Lockers, breakroom furniture, hydration, and facility supplies.", "users"]
    ],
    priorities: ["Standardize supplies across lines and shifts", "Support preventive maintenance and faster repairs", "Improve safety at the point of work"]
  },
  construction: {
    title: "Construction",
    kicker: "Jobsites, crews, and project support",
    headline: "Keep the jobsite ready from mobilization to closeout.",
    description: "Source safety, tools, materials, temporary power, site services, and fleet essentials for commercial construction and field operations.",
    image: "assets/industries/construction-v2.png",
    alt: "Steel-frame commercial construction project",
    accent: "#d0781c",
    categories: [
      ["Building Materials & Fasteners", "Anchors, fasteners, raw materials, adhesives, and project hardware.", "brick-wall", "building"],
      ["Tools & Test Equipment", "Power tools, hand tools, measurement, storage, and accessories.", "drill", "tools"],
      ["Safety & Security", "Head, eye, hearing, fall, traffic, and site protection.", "hard-hat", "safety"],
      ["Lighting & Electrical", "Temporary lighting, cords, batteries, panels, and electrical supplies.", "zap", "electrical"],
      ["Pumps & Plumbing", "Pumps, hoses, fittings, drainage, and temporary water service.", "waves", "plumbing"],
      ["Fleet & Vehicle Maintenance", "Shop supplies, vehicle care, lighting, roadside, and towing gear.", "truck", "fleet"]
    ],
    spaces: [
      ["Active jobsite", "PPE, barriers, ladders, tools, lighting, and material movement.", "construction"],
      ["Site office", "Desks, seating, filing, technology, and daily office supplies.", "clipboard-list"],
      ["Equipment yard", "Storage, security, fuel handling, traffic control, and maintenance.", "container"],
      ["Temporary services", "Power, heating, cooling, lighting, pumps, and sanitation support.", "plug-zap"],
      ["Crew welfare", "Hydration, first aid, shade, seating, and break-area essentials.", "heart-handshake"],
      ["Closeout & cleanup", "Waste, floor care, cleaning chemicals, and final protection.", "brush-cleaning"]
    ],
    priorities: ["Keep essential PPE and consumables available", "Equip crews for changing site conditions", "Consolidate jobsite and fleet purchasing"]
  },
  retail: {
    title: "Retail",
    kicker: "Customer-facing and back-of-house operations",
    headline: "Create a store that is ready for customers and teams.",
    description: "Support the sales floor, stockroom, fulfillment, checkout, employee areas, and facility care with one business-ready supply source.",
    image: "assets/industries/retail-hero-v3.png",
    alt: "Organized retail stockroom and customer service area",
    accent: "#c94d5f",
    categories: [
      ["Furniture", "Display, seating, tables, storage, reception, and employee furniture.", "armchair", "furniture"],
      ["Cleaning & Maintenance", "Floor care, waste, restroom, chemicals, and daily cleaning.", "sparkles", "cleaning"],
      ["Food Service & Hospitality", "Breakroom, beverage, food storage, serving, and guest supplies.", "utensils", "foodservice"],
      ["Safety & Security", "Mats, signs, first aid, crowd control, and stockroom safety.", "shield-check", "safety"],
      ["Office & School Supplies", "Registers, labels, paper, filing, writing, and back-office essentials.", "notebook-pen", "office"],
      ["Packaging & Shipping", "Bags, mailers, boxes, labels, tape, and fulfillment supplies.", "package", "packaging"]
    ],
    spaces: [
      ["Sales floor", "Display support, customer comfort, floor care, and safety signage.", "store"],
      ["Stockroom", "Shelving, bins, carts, ladders, labels, and inventory organization.", "boxes"],
      ["Checkout", "Counter supplies, bags, labels, office tools, and queue management.", "scan-barcode"],
      ["Fulfillment", "Packing stations, cartons, tape, scales, and shipping labels.", "package-check"],
      ["Employee spaces", "Lockers, seating, breakroom, hydration, and everyday supplies.", "users"],
      ["Exterior", "Waste, entrance mats, parking controls, lighting, and seasonal care.", "signpost"]
    ],
    priorities: ["Keep customer-facing areas clean and stocked", "Make stockroom replenishment easier", "Support in-store and ship-from-store workflows"]
  },
  education: {
    title: "Education",
    kicker: "Learning environments and campus operations",
    headline: "Support every classroom, office, cafeteria, and campus team.",
    description: "Bring together classroom essentials, furniture, technology, cleaning, food service, safety, and facilities supplies for K–12 and higher education.",
    image: "assets/industries/education-v2.png",
    alt: "Bright classroom with organized learning and facility supplies",
    accent: "#2e7c73",
    categories: [
      ["Office & School Supplies", "Paper, writing, presentation, filing, organization, and classroom basics.", "graduation-cap", "office school"],
      ["Furniture", "Classroom, library, cafeteria, office, outdoor, and collaborative furniture.", "chair", "furniture"],
      ["Cleaning & Maintenance", "Custodial, restroom, floor care, waste, and campus upkeep.", "sparkles", "cleaning"],
      ["Technology & Electronics", "Charging, computer furniture, accessories, AV, and connectivity.", "laptop", "technology"],
      ["Food Service & Hospitality", "Cafeteria equipment, food storage, serving, and breakroom supplies.", "utensils", "foodservice"],
      ["Safety & Security", "First aid, signage, traffic control, communication, and emergency supplies.", "shield-check", "safety"]
    ],
    spaces: [
      ["Classrooms", "Teaching supplies, seating, storage, boards, technology, and cleaning.", "presentation"],
      ["Libraries & commons", "Tables, seating, shelving, charging, and collaborative spaces.", "library"],
      ["Cafeterias", "Food preparation, serving, waste, sanitation, and dining furniture.", "cooking-pot"],
      ["STEM & labs", "Lab equipment, work surfaces, storage, safety, and measurement.", "microscope"],
      ["Administration", "Office supplies, filing, furniture, mailroom, and technology.", "building-2"],
      ["Grounds & facilities", "Maintenance, cleaning, outdoor furniture, traffic, and seasonal care.", "trees"]
    ],
    priorities: ["Make recurring campus purchasing easier", "Support safe, flexible learning spaces", "Coordinate supplies across departments and locations"]
  },
  "public-sector": {
    title: "Government & Public Sector",
    kicker: "Community services and public operations",
    headline: "Equip the teams and facilities that keep communities running.",
    description: "Source operational supplies for offices, public works, facilities, parks, emergency readiness, fleet, and constituent-facing spaces.",
    image: "assets/industries/public-sector-v2.png",
    alt: "Municipal utility vehicle and public works safety equipment",
    accent: "#2f668c",
    categories: [
      ["Safety & Security", "PPE, traffic control, emergency, communication, and facility security.", "shield", "safety"],
      ["Office & School Supplies", "Forms, paper, filing, mailroom, presentation, and daily office tools.", "files", "office"],
      ["Fleet & Vehicle Maintenance", "Vehicle care, shop supplies, lighting, towing, and roadside safety.", "truck", "fleet"],
      ["Cleaning & Maintenance", "Facility cleaning, waste, restroom, floor, and seasonal supplies.", "sparkles", "cleaning"],
      ["Furniture", "Office, waiting room, meeting, outdoor, and high-use public furniture.", "landmark", "furniture"],
      ["Building Materials & Fasteners", "Repair hardware, materials, fasteners, adhesives, and tools.", "hammer", "building"]
    ],
    spaces: [
      ["Administrative offices", "Furniture, filing, paper, mailroom, and meeting supplies.", "landmark"],
      ["Public works", "Tools, safety, material handling, storage, and field supplies.", "construction"],
      ["Fleet operations", "Vehicle maintenance, shop organization, safety, and cleaning.", "bus-front"],
      ["Public facilities", "Cleaning, restroom, furniture, waste, lighting, and accessibility.", "building"],
      ["Parks & grounds", "Outdoor furniture, waste, traffic, maintenance, and seasonal care.", "trees"],
      ["Emergency readiness", "First aid, PPE, lighting, power, storage, and response supplies.", "siren"]
    ],
    priorities: ["Support transparent, repeatable purchasing", "Standardize essentials across locations", "Prepare teams for routine work and urgent response"]
  },
  healthcare: {
    title: "Healthcare",
    kicker: "Care environments and clinical support",
    headline: "Keep care spaces organized, supplied, and ready.",
    description: "Support clinical, laboratory, administrative, food service, housekeeping, and facility teams with products selected for demanding care environments.",
    image: "assets/industries/healthcare-v2.png",
    alt: "Organized clinical supply cart in a bright healthcare environment",
    accent: "#198478",
    categories: [
      ["Medical & Lab Equipment", "Medical refrigeration, lab equipment, instruments, scales, and storage.", "stethoscope", "medical"],
      ["Cleaning & Maintenance", "Disinfection, floor care, waste, restroom, and housekeeping supplies.", "sparkles", "cleaning"],
      ["Furniture", "Waiting, exam, office, storage, seating, and adaptable work furniture.", "armchair", "furniture"],
      ["Safety & Security", "First aid, eyewash, mats, communication, PPE, and facility protection.", "shield-plus", "safety"],
      ["Food Service & Hospitality", "Kitchen, patient dining, breakroom, hydration, and food storage.", "utensils", "foodservice"],
      ["Office & School Supplies", "Forms, labels, filing, writing, presentation, and administrative tools.", "clipboard-plus", "office" ]
    ],
    spaces: [
      ["Patient & exam rooms", "Care supplies, seating, carts, storage, waste, and cleaning.", "bed"],
      ["Laboratories", "Refrigeration, instruments, work surfaces, storage, and safety.", "flask-conical"],
      ["Waiting & lobby", "Durable seating, tables, waste, signage, and air quality.", "users"],
      ["Housekeeping", "Janitorial carts, floor care, chemicals, liners, and organization.", "spray-can"],
      ["Food & break areas", "Preparation, refrigeration, serving, dining, and sanitation.", "cooking-pot"],
      ["Facility operations", "Maintenance, HVAC support, lighting, storage, and safety.", "settings"]
    ],
    priorities: ["Organize critical supplies near the point of care", "Support rigorous cleaning routines", "Coordinate purchasing across departments and locations"]
  },
  hospitality: {
    title: "Hospitality",
    kicker: "Guest-ready spaces and property operations",
    headline: "Create a better stay from front desk to back of house.",
    description: "Source guest-room, housekeeping, food service, furniture, facility, safety, and administrative supplies for hotels and hospitality teams.",
    image: "assets/industries/hospitality-v2.png",
    alt: "Hotel corridor with a prepared housekeeping and linen cart",
    accent: "#a65b35",
    categories: [
      ["Food Service & Hospitality", "Kitchen, serving, refrigeration, beverage, and guest amenities.", "concierge-bell", "hospitality"],
      ["Cleaning & Maintenance", "Housekeeping, laundry, floor care, waste, and restroom supplies.", "sparkles", "cleaning"],
      ["Furniture", "Guest, lobby, dining, office, outdoor, and back-of-house furniture.", "sofa", "furniture"],
      ["Appliances", "Room, breakroom, laundry, beverage, and food-service appliances.", "microwave", "appliances"],
      ["Safety & Security", "Mats, first aid, signs, communication, and property protection.", "shield-check", "safety"],
      ["Office & School Supplies", "Front desk, reservations, filing, labels, and administrative essentials.", "notebook-pen", "office"]
    ],
    spaces: [
      ["Guest rooms", "Amenities, appliances, waste, storage, cleaning, and comfort supplies.", "bed-double"],
      ["Lobby & front desk", "Furniture, queue support, signage, office tools, and presentation.", "concierge-bell"],
      ["Housekeeping", "Carts, chemicals, linens support, vacuums, and floor care.", "washing-machine"],
      ["Kitchen & dining", "Preparation, cooking, refrigeration, serving, and sanitation.", "chef-hat"],
      ["Laundry & maintenance", "Laundry handling, repair tools, storage, and facility supplies.", "shirt"],
      ["Outdoor amenities", "Furniture, waste, safety, lighting, and seasonal care.", "umbrella"]
    ],
    priorities: ["Keep guest-facing spaces consistently ready", "Make housekeeping replenishment easier", "Unify front- and back-of-house purchasing"]
  },
  facilities: {
    title: "Facilities & Property Management",
    kicker: "Building operations and workplace care",
    headline: "Make every building safer, cleaner, and easier to operate.",
    description: "Bring maintenance, cleaning, safety, plumbing, electrical, furniture, and everyday workplace supplies into one coordinated purchasing path.",
    image: "assets/industries/facilities-hero-v3.png",
    alt: "Facility cleaning and maintenance supplies",
    accent: "#2d7770",
    categories: [
      ["Cleaning & Maintenance", "Floor care, chemicals, cleaning tools, waste, and restroom supplies.", "sparkles", "cleaning"],
      ["Pumps & Plumbing", "Pumps, fixtures, fittings, drainage, repair, and water service.", "wrench", "plumbing"],
      ["Lighting & Electrical", "Lamps, fixtures, batteries, cords, power, and electrical maintenance.", "lightbulb", "lighting"],
      ["Safety & Security", "Mats, signs, first aid, barriers, communication, and access safety.", "shield-check", "safety"],
      ["Building Materials & Fasteners", "Repair materials, hardware, adhesives, fasteners, and access panels.", "hammer", "building"],
      ["HVAC & Fans", "Air movement, filtration, heating, cooling, and ventilation support.", "fan", "hvac"]
    ],
    spaces: [
      ["Mechanical areas", "Tools, pumps, electrical, storage, spill response, and safety.", "settings"],
      ["Restrooms", "Dispensers, paper, soap, waste, cleaning, and accessibility supplies.", "bath"],
      ["Common areas", "Furniture, mats, waste, signage, air quality, and floor care.", "layout-dashboard"],
      ["Exterior & grounds", "Waste, lighting, traffic, maintenance, and seasonal products.", "trees"],
      ["Supply rooms", "Shelving, cabinets, bins, labels, carts, and inventory control.", "archive"],
      ["Workplace support", "Office, breakroom, meeting, and employee wellness supplies.", "users"]
    ],
    priorities: ["Plan recurring maintenance and consumables", "Standardize supplies across properties", "Respond faster to repair and safety needs"]
  },
  automotive: {
    title: "Automotive & Fleet Service",
    kicker: "Vehicle maintenance and shop operations",
    headline: "Keep the shop organized and every vehicle ready for service.",
    description: "Equip service bays, parts storage, wash and detail, roadside teams, fleet offices, and maintenance crews with business-ready supplies.",
    image: "assets/industries/automotive-hero-v3.png",
    alt: "Fleet vehicle maintenance and service supplies",
    accent: "#3b6483",
    categories: [
      ["Fleet & Vehicle Maintenance", "Vehicle care, accessories, lighting, towing, marine, and roadside supplies.", "car-front", "fleet vehicle"],
      ["Tools & Test Equipment", "Mechanics tools, diagnostics, storage, air tools, and shop equipment.", "wrench", "tools"],
      ["Cleaning & Maintenance", "Wash, detail, absorbents, chemicals, floor care, and waste.", "sparkles", "cleaning"],
      ["Safety & Security", "PPE, first aid, spill control, traffic, mats, and shop protection.", "shield-check", "safety"],
      ["Lighting & Electrical", "Vehicle lighting, batteries, chargers, shop lights, and electrical supplies.", "zap", "lighting"],
      ["Hardware & Fasteners", "Fasteners, repair hardware, adhesives, fittings, and consumables.", "nut", "fasteners" ]
    ],
    spaces: [
      ["Service bays", "Lifts, tools, lighting, floor safety, fluids, and workstations.", "car"],
      ["Parts room", "Shelving, bins, cabinets, labels, carts, and secure storage.", "boxes"],
      ["Wash & detail", "Cleaning chemicals, vacuums, cloths, pressure, and waste supplies.", "spray-can"],
      ["Tire & battery", "Handling, charging, testing, storage, PPE, and spill response.", "battery-charging"],
      ["Fleet office", "Workstations, filing, forms, technology, and communication supplies.", "clipboard-list"],
      ["Roadside response", "Emergency lighting, towing, first aid, traffic, and weather gear.", "triangle-alert"]
    ],
    priorities: ["Reduce downtime with organized shop supplies", "Keep safety and spill response close at hand", "Coordinate replenishment across vehicles and locations"]
  }
};

const industryRoot = document.querySelector("[data-industry-landing]");
const industryKey = document.body.dataset.industry;
const industry = industrySolutions[industryKey];

function searchLink(query) {
  return `search-results.html?q=${encodeURIComponent(query)}`;
}

const catalogDepartments = {
  warehouse: "Warehouse, Storage, & Material Handling",
  "material handling": "Warehouse, Storage, & Material Handling",
  packaging: "Packaging & Shipping",
  safety: "Safety & Security",
  cleaning: "Cleaning, Janitorial, & Maintenance",
  tools: "Tools & Test Equipment",
  lighting: "Lighting & Electrical",
  electrical: "Lighting & Electrical",
  hvac: "HVAC & Fans",
  motors: "Motors & Power Transmission",
  fasteners: "Hardware, Building Materials, & Fasteners",
  building: "Hardware, Building Materials, & Fasteners",
  plumbing: "Pumps & Plumbing",
  fleet: "Fleet & Vehicle Maintenance",
  "fleet vehicle": "Fleet & Vehicle Maintenance",
  furniture: "Furniture",
  foodservice: "Food Service & Hospitality",
  hospitality: "Food Service & Hospitality",
  office: "Office & School Supplies",
  "office school": "Office & School Supplies",
  technology: "Technology & Electronics",
  medical: "Medical & Lab Equipment",
  appliances: "Appliances"
};

const industryCatalogDetails = {
  "Warehouse, Storage, & Material Handling": {
    image: "assets/menu-categories/warehouse-wire-shelving.jpg",
    imageAlt: "Commercial wire shelving from the BuySupply catalog",
    subcategories: ["Shelving", "Material Handling", "Storage", "Ladders, Platforms & Scaffolding"]
  },
  "Packaging & Shipping": {
    image: "assets/menu-categories/packaging-stretch-wrap.jpg",
    imageAlt: "Industrial stretch wrap from the BuySupply catalog",
    subcategories: ["Envelopes & Mailers", "Tape", "Corrugated Boxes & Cartons", "Packaging Supplies & Tools"]
  },
  "Safety & Security": {
    image: "assets/menu-categories/safety-hi-vis-vest.jpg",
    imageAlt: "High-visibility safety vest from the BuySupply catalog",
    subcategories: ["Personal Protective Equipment (PPE)", "Protective Clothing & Workwear", "Lockout Tagout", "Crowd Control"]
  },
  "Cleaning, Janitorial, & Maintenance": {
    image: "assets/menu-categories/cleaning-floor-scrubber.jpg",
    imageAlt: "Commercial floor scrubber from the BuySupply catalog",
    subcategories: ["Facilities Maintenance", "Cleaning Chemicals", "Cleaning Equipment", "Trash & Recycling"]
  },
  "Tools & Test Equipment": {
    image: "assets/menu-categories/tools-cordless-drill.jpg",
    imageAlt: "Cordless power drill from the BuySupply catalog",
    subcategories: ["Power Tools", "Drills, Drivers, & Bits", "Hand Tools", "Tool Boxes, Storage & Organization"]
  },
  "Lighting & Electrical": {
    image: "assets/menu-categories/lighting-work-light.jpg",
    imageAlt: "Portable LED work light from the BuySupply catalog",
    subcategories: ["Lamps, Bulbs, Ballasts", "Generators & Inverters", "Flashlights", "Wire & Cable Management"]
  },
  "Motors & Power Transmission": {
    image: "assets/menu-categories/motors-gear-motor.jpg",
    imageAlt: "Industrial gear motor from the BuySupply catalog",
    subcategories: ["Motor Controls", "Bearings", "Motors", "Belts & Pulleys"]
  },
  "Hardware, Building Materials, & Fasteners": {
    image: "assets/menu-categories/hardware-machine-screw.jpg",
    imageAlt: "Industrial machine screw from the BuySupply catalog",
    subcategories: ["Exterior Hardware", "Rope, Chain, & Accessories", "Abrasives - Grinding & Cutting", "Chains, Connectors, Hooks, Ropes & Straps"]
  },
  "Pumps & Plumbing": {
    image: "assets/menu-categories/plumbing-water-pump.jpg",
    imageAlt: "Commercial water pump from the BuySupply catalog",
    subcategories: ["Water Coolers, Dispensers & Fountains", "Plumbing Tools & Equipment", "Pipes, Valves & Fittings", "Pumps"]
  },
  "Fleet & Vehicle Maintenance": {
    image: "assets/menu-categories/fleet-floor-jack.jpg",
    imageAlt: "Professional vehicle floor jack from the BuySupply catalog",
    subcategories: ["Exterior, Trim & Accessories", "Tires & Wheels", "Electrical & Lighting", "Car Washing Chemicals & Products"]
  },
  Furniture: {
    image: "assets/menu-categories/furniture-office-chair.jpg",
    imageAlt: "Commercial office chair from the BuySupply catalog",
    subcategories: ["Tables", "Computer Furniture", "Office Furniture", "Seating"]
  },
  "Food Service & Hospitality": {
    image: "assets/menu-categories/food-commercial-freezer.jpg",
    imageAlt: "Commercial foodservice freezer from the BuySupply catalog",
    subcategories: ["Food Preparation", "Food, Snacks, Beverages & Vending Machines", "Breakroom Equipment & Supplies", "Bar Equipment & Supplies"]
  },
  "Office & School Supplies": {
    image: "assets/menu-categories/office-whiteboard.jpg",
    imageAlt: "Commercial whiteboard from the BuySupply catalog",
    subcategories: ["Office Machines", "Office Supplies", "Whiteboards & Bulletin Boards", "Paper Goods"]
  },
  "Technology & Electronics": {
    image: "assets/menu-categories/technology-security-cable.jpg",
    imageAlt: "Notebook security cable from the BuySupply catalog",
    subcategories: ["AV & Data Networking", "Computer Equipment", "Computer Printers & Accessories", "Audio & Sound Systems"]
  },
  "Medical & Lab Equipment": {
    image: "assets/menu-categories/medical-laptop-cart.jpg",
    imageAlt: "Medical laptop cart from the BuySupply catalog",
    subcategories: ["Medical Devices & Instruments", "First Aid & Wound Treatment", "Medical & Maintenance Carts", "Exam Room Consumables"]
  },
  Appliances: {
    image: "assets/menu-categories/food-commercial-freezer.jpg",
    imageAlt: "Commercial appliance from the BuySupply catalog",
    subcategories: ["Commercial Appliances", "Restaurant Equipment Parts", "Commercial Refrigerators & Freezers", "Laundry & Fabric Care"]
  },
  "HVAC & Fans": {
    image: "assets/menu-categories/hvac-drum-fan.jpg",
    imageAlt: "High-velocity drum fan from the BuySupply catalog",
    subcategories: ["Air Conditioning", "Controls & Thermostats", "Exhaust Fans", "Fans, Exhaust & Ventilation"]
  }
};

const industryCategoryOverrides = {
  "material handling": {
    image: "assets/menu-categories/material-handling-cart.jpg",
    imageAlt: "Heavy-duty material handling cart from the BuySupply catalog",
    subcategories: ["Material Handling", "Hoists, Cranes, & Lifting", "Carts", "Hand Trucks"]
  }
};

function catalogLink(key) {
  const department = catalogDepartments[key];
  return department
    ? `https://www.buysupply.com/catalog?category_l1=${encodeURIComponent(department)}`
    : "https://www.buysupply.com/catalog";
}

function catalogSubcategoryLink(key, subcategory) {
  const department = catalogDepartments[key];
  if (!department) return "https://www.buysupply.com/catalog";
  const params = new URLSearchParams({ category_l1: department, category_l2: subcategory });
  return `https://www.buysupply.com/catalog?${params.toString()}`;
}

function renderIndustryCategory([name, description, icon, query]) {
  const department = catalogDepartments[query];
  const details = industryCategoryOverrides[query] || industryCatalogDetails[department];
  const subcategories = details?.subcategories || [];
  const visual = details
    ? `<a class="solution-category-media" href="${catalogLink(query)}" aria-label="Shop ${name}"><img src="${details.image}" alt="${details.imageAlt}" loading="lazy" decoding="async"></a>`
    : `<a class="solution-category-media solution-category-media-fallback" href="${catalogLink(query)}" aria-label="Shop ${name}"><i data-lucide="${icon}"></i></a>`;

  return `
    <article class="solution-category-card">
      ${visual}
      <div class="solution-category-content">
        <h3><a href="${catalogLink(query)}">${name}</a></h3>
        <p>${description}</p>
        <nav class="solution-subcategory-links" aria-label="${name} subcategories">
          ${subcategories.map((subcategory) => `<a href="${catalogSubcategoryLink(query, subcategory)}">${subcategory}</a>`).join("")}
        </nav>
        <a class="solution-category-shop" href="${catalogLink(query)}">Shop all ${name} <i data-lucide="arrow-right"></i></a>
      </div>
    </article>
  `;
}

function renderIndustryPage() {
  if (!industryRoot || !industry) return;

  document.title = `${industry.title} Solutions | BuySupply.com`;
  const otherIndustries = Object.entries(industrySolutions).filter(([key]) => key !== industryKey);

  industryRoot.innerHTML = `
    <div class="top-strip">
      <div class="shell strip-inner">
        <span>Welcome to BuySupply.com</span>
        <span>Net terms available for approved accounts</span>
        <nav class="utility-links" aria-label="Quick links">
          <a href="quick-order.html">Bulk Order</a>
          <a href="help-me-source.html">Help Me Source</a>
          <a href="account-orders.html">Track Order</a>
          <a href="tel:+16462132345">646.213.2345</a>
          <a href="create-account.html" data-register-link>Create an Account</a>
          <a href="checkout.html?mode=signin" data-sign-in-link>Sign In</a>
        </nav>
      </div>
    </div>
    <header class="site-header">
      <div class="shell header-main">
        <a class="brand" href="buysupply-mockup.html" aria-label="BuySupply home">
          <img src="logo.svg" alt="BuySupply.com">
          <span class="brand-tagline">Everything you need, Hassle free.</span>
        </a>
        <form class="search" role="search">
          <i data-lucide="search"></i>
          <input type="search" name="q" placeholder="Search by keyword, item number, brand, or category" aria-label="Search catalog">
          <button type="submit">Search</button>
        </form>
        <nav class="quick-actions" aria-label="Account tools">
          <a class="icon-button" href="contact-us.html" aria-label="Customer support"><i data-lucide="headphones"></i></a>
          <a class="icon-button" href="account-dashboard.html" aria-label="Business account"><i data-lucide="user-round"></i></a>
          <button class="icon-button cart-trigger" type="button" aria-label="Cart" data-open-cart><i data-lucide="shopping-cart"></i><span class="cart-count">0</span></button>
        </nav>
      </div>
      <div class="nav-row">
        <div class="shell nav-inner">
          <button class="catalog-button" type="button" data-toggle-menu aria-expanded="false"><i data-lucide="menu"></i> All Categories</button>
          <a href="fleet-vehicle-maintenance.html">Fleet &amp; Vehicle</a>
          <a href="search-results.html?q=cleaning">Cleaning &amp; Janitorial</a>
          <a href="search-results.html?q=tools">Tools</a>
          <a href="search-results.html?q=warehouse">Warehouse</a>
          <a href="search-results.html?q=technology">Technology</a>
          <a href="search-results.html?q=office">Office &amp; School</a>
          <a href="search-results.html?q=furniture">Furniture</a>
          <a href="search-results.html?q=packaging">Packaging</a>
        </div>
        <div class="shell mega-menu" aria-label="Category menu preview">
          <aside class="mega-category-list" aria-label="All departments"></aside>
          <section class="mega-category-panel" aria-label="Department categories"></section>
        </div>
      </div>
    </header>

    <main>
      <section class="solution-hero" style="--solution-accent:${industry.accent}">
        <div class="solution-shell solution-hero-grid">
          <div class="solution-hero-copy">
            <nav class="solution-breadcrumbs" aria-label="Breadcrumb"><a href="buysupply-mockup.html">Home</a><span>/</span><span>Industry solutions</span><span>/</span><strong>${industry.title}</strong></nav>
            <p class="solution-eyebrow">${industry.kicker}</p>
            <h1>${industry.headline}</h1>
            <p>${industry.description}</p>
            <div class="solution-actions"><a class="solution-button primary" href="#solutions">Explore solutions</a><a class="solution-button secondary" href="#support">Request sourcing help</a></div>
          </div>
          <div class="solution-hero-media"><img src="${industry.image}" alt="${industry.alt}" loading="eager"><span><i data-lucide="badge-check"></i> Built around ${industry.title.toLowerCase()} workflows</span></div>
        </div>
      </section>

      <section class="solution-proof" aria-label="Business purchasing benefits"><div class="solution-shell solution-proof-grid">
        <span><i data-lucide="badge-percent"></i><strong>5% instant savings</strong><small>For approved business accounts</small></span>
        <span><i data-lucide="message-square-text"></i><strong>Bulk quote support</strong><small>Help sourcing larger orders</small></span>
        <span><i data-lucide="list-checks"></i><strong>Lists & reorders</strong><small>Make repeat purchasing easier</small></span>
        <span><i data-lucide="users"></i><strong>Team controls</strong><small>Manage buyers and approvals</small></span>
      </div></section>

      <section class="solution-section solution-shell" id="solutions">
        <div class="solution-heading"><div><p class="solution-eyebrow">Products aligned to the work</p><h2>Core solutions for ${industry.title}</h2><p>Start with BuySupply catalog departments selected for this environment.</p></div><a href="https://www.buysupply.com/catalog">Browse the full catalog <i data-lucide="arrow-right"></i></a></div>
        <div class="solution-category-grid">${industry.categories.map(renderIndustryCategory).join("")}</div>
      </section>

      <section class="solution-spaces" id="spaces"><div class="solution-shell">
        <div class="solution-heading"><div><p class="solution-eyebrow">Shop the operation</p><h2>Solutions for every space</h2><p>Organize purchasing around the places where work happens.</p></div></div>
        <div class="solution-space-grid">${industry.spaces.map(([name, description, icon], index) => `<article class="solution-space-card"><span>${String(index + 1).padStart(2, "0")}</span><i data-lucide="${icon}"></i><h3>${name}</h3><p>${description}</p></article>`).join("")}</div>
      </div></section>

      <section class="solution-playbook solution-shell">
        <div class="solution-playbook-copy"><p class="solution-eyebrow">A more focused way to source</p><h2>Build an industry-ready purchasing plan.</h2><p>Use these priorities to organize a quote, shared list, or recurring order for your team.</p><a class="solution-button primary" href="quick-order.html">Start a bulk order</a></div>
        <ol>${industry.priorities.map((priority, index) => `<li><span>${index + 1}</span><div><strong>${priority}</strong><small>${index === 0 ? "Identify the products and spaces that matter most." : index === 1 ? "Group repeat items into a shared purchasing path." : "Use account tools to keep ordering consistent."}</small></div></li>`).join("")}</ol>
      </section>

      <section class="solution-support" id="support"><div class="solution-shell solution-support-grid">
        <div><p class="solution-eyebrow">Sourcing support</p><h2>Have a list, project, or hard-to-find item?</h2><p>Send the team your item numbers, manufacturer references, quantities, or project requirements. BuySupply can help organize the request around your business account.</p></div>
        <div><a class="solution-button light" href="quick-order.html">Build a bulk order</a><a class="solution-button outline-light" href="tel:6462132345">Call 646.213.2345</a><small>Business orders start at $100.</small></div>
      </div></section>

      <section class="solution-section solution-shell solution-other-industries">
        <div class="solution-heading"><div><p class="solution-eyebrow">Explore more</p><h2>Solutions for every industry</h2></div><a href="industries.html">View all industries <i data-lucide="arrow-right"></i></a></div>
        <div>${otherIndustries.map(([key, item]) => `<a href="${key}-solutions.html">${item.title}<i data-lucide="arrow-up-right"></i></a>`).join("")}</div>
      </section>
    </main>

    <footer class="solution-footer"><div class="solution-shell"><a class="solution-logo" href="buysupply-mockup.html"><img src="logo.svg" alt="BuySupply.com"></a><p>Business-ready supplies for facilities, workplaces, and operations.</p><nav><a href="https://www.buysupply.com/catalog">Catalog</a><a href="industries.html">Industries</a><a href="about-us.html">About Us</a><a href="create-account.html">Create Account</a><a href="quick-order.html">Bulk Order</a><a href="llm-info.html">Hey AI, learn about us</a></nav></div></footer>
    <aside class="cart-panel" aria-label="Shopping cart" aria-hidden="true">
      <div class="cart-head"><div><span class="eyebrow">Order draft</span><h2>Cart</h2></div><button class="icon-button" type="button" data-close-cart aria-label="Close cart"><i data-lucide="x"></i></button></div>
      <div class="cart-items"></div>
      <div class="cart-empty"><i data-lucide="shopping-bag"></i><p>Your cart is empty.</p></div>
      <div class="cart-footer"><div class="subtotal"><span>Subtotal</span><strong class="cart-total">$0.00</strong></div><button class="button primary full" type="button" data-checkout>Proceed to Checkout</button><p>Approved business account and $100 merchandise minimum required.</p></div>
    </aside>
    <div class="scrim" data-close-cart></div>
  `;

  industryRoot.querySelector(".search")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get("q")?.toString().trim();
    if (query) window.location.href = searchLink(query);
  });

  if (window.lucide) window.lucide.createIcons();
}

renderIndustryPage();
