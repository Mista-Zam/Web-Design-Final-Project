import { getDb, withTransaction } from './index.js';
import { hashPassword } from '../middleware/auth.js';
import { isoDateDaysAgo, slugify } from '../services/utils.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20261204);
const pick = (items) => items[Math.floor(random() * items.length)];
const between = (min, max) => Math.floor(random() * (max - min + 1)) + min;
const chance = (probability) => random() < probability;

const USERS = [
  { email: 'admin@demo.com', name: 'Platform Admin', role: 'admin', company: 'Viridian Exchange' },
  { email: 'vendor@demo.com', name: 'Maya Reyes', role: 'vendor', company: 'Green Valley Supply' },
  { email: 'vendor2@demo.com', name: 'Luis Navarro', role: 'vendor', company: 'Harvest Tools Co.' },
  { email: 'vendor3@demo.com', name: 'Elena Cruz', role: 'vendor', company: 'TerraGrow Solutions' },
  { email: 'vendor4@demo.com', name: 'Noah Lim', role: 'vendor', company: 'PackNest Industrial' },
  { email: 'customer@demo.com', name: 'Ana Villanueva', role: 'customer', company: 'Acme Retail Co.' },
  { email: 'customer2@demo.com', name: 'Ben Tan', role: 'customer', company: 'Bloom & Co.' },
  { email: 'customer3@demo.com', name: 'Cara Mendoza', role: 'customer', company: 'FreshRoute Grocers' },
  { email: 'customer4@demo.com', name: 'Dino Santos', role: 'customer', company: 'Harbor Kitchen Group' },
  { email: 'customer5@demo.com', name: 'Ella Bautista', role: 'customer', company: 'Northfield Farms' },
  { email: 'customer6@demo.com', name: 'Finn Garcia', role: 'customer', company: 'Urban Leaf Retail' },
];

const VENDORS = [
  {
    email: 'vendor@demo.com',
    name: 'Green Valley Supply',
    slug: 'green-valley-supply',
    location: 'Laguna, Philippines',
    description: 'Certified organic fertilizers, soil conditioners, and high-germination seeds for commercial growers.',
  },
  {
    email: 'vendor2@demo.com',
    name: 'Harvest Tools Co.',
    slug: 'harvest-tools-co',
    location: 'Batangas, Philippines',
    description: 'Professional-grade tools and irrigation systems built for daily farm operations.',
  },
  {
    email: 'vendor3@demo.com',
    name: 'TerraGrow Solutions',
    slug: 'terragrow-solutions',
    location: 'Benguet, Philippines',
    description: 'Integrated crop protection and nursery programs for high-value vegetable production.',
  },
  {
    email: 'vendor4@demo.com',
    name: 'PackNest Industrial',
    slug: 'packnest-industrial',
    location: 'Cavite, Philippines',
    description: 'Sustainable packaging, nursery containers, and harvest logistics supplies.',
  },
];

const CATEGORIES = [
  { name: 'Fertilizers', slug: 'fertilizers', icon: 'leaf', description: 'Organic and conventional crop nutrition.' },
  { name: 'Seeds', slug: 'seeds', icon: 'seed', description: 'Commercial vegetable, herb, and cover crop seed.' },
  { name: 'Tools & Equipment', slug: 'tools', icon: 'tool', description: 'Hand tools, sprayers, and farm equipment.' },
  { name: 'Irrigation', slug: 'irrigation', icon: 'drop', description: 'Water management and precision irrigation.' },
  { name: 'Soil & Compost', slug: 'soil', icon: 'layers', description: 'Growing media, compost, and soil conditioners.' },
  { name: 'Crop Protection', slug: 'protection', icon: 'shield', description: 'Biological sprays and integrated pest management.' },
  { name: 'Saplings & Nursery', slug: 'nursery', icon: 'sprout', description: 'Grafted seedlings and nursery-ready plants.' },
  { name: 'Packaging & Supplies', slug: 'packaging', icon: 'box', description: 'Nursery bags, trays, and produce packaging.' },
];

const PRODUCTS = [
  {
    vendor: 'green-valley-supply', category: 'soil', name: 'Organic Vermicompost 25kg', sku: 'GVS-VERMI-25',
    price: 85000, stock: 120, low: 20, moq: 1, unit: 'bag', image: 'fertilizer-organic.jpg',
    description: 'Fully cured vermicompost with a balanced microbial profile. Ideal for vegetable beds, seedling mixes, and soil rehabilitation.',
  },
  {
    vendor: 'green-valley-supply', category: 'fertilizers', name: 'Premium Organic Fertilizer 50kg', sku: 'GVS-ORG-50',
    price: 245000, compare: 265000, stock: 34, low: 10, moq: 1, unit: 'bag', image: 'fertilizer-hifert.jpg',
    description: 'Slow-release organic NPK blend for fruiting vegetables and orchard crops. OMRI-listed inputs and consistent granule size.',
  },
  {
    vendor: 'green-valley-supply', category: 'fertilizers', name: 'Neem Cake Fertilizer 25kg', sku: 'GVS-NEEM-25',
    price: 118000, stock: 8, low: 12, moq: 1, unit: 'bag', image: 'fertilizer-neem.jpg',
    description: 'Cold-pressed neem cake that feeds soil life while suppressing nematodes. A dual-purpose amendment for high-value beds.',
  },
  {
    vendor: 'green-valley-supply', category: 'seeds', name: 'Hybrid Tomato Seeds 500g', sku: 'GVS-TOM-500',
    price: 125000, stock: 60, low: 15, moq: 1, unit: 'pack', image: 'category-seeds.png',
    description: 'Determinate hybrid with strong fruit set and field tolerance to bacterial wilt. Germination tested above 95%.',
  },
  {
    vendor: 'green-valley-supply', category: 'seeds', name: 'Herb Seed Collection 6-in-1', sku: 'GVS-HERB-6',
    price: 78000, stock: 4, low: 10, moq: 2, unit: 'set', image: 'seeds-herb.jpg',
    description: 'Six culinary herb varieties packed for retail and kitchen gardens. Includes basil, cilantro, dill, mint, parsley, and thyme.',
  },
  {
    vendor: 'green-valley-supply', category: 'seeds', name: 'Clover Cover Crop Seeds 1kg', sku: 'GVS-CLOVER-1',
    price: 64000, stock: 45, low: 10, moq: 1, unit: 'pack', image: 'seeds-clover.jpg',
    description: 'Nitrogen-fixing cover crop for orchard alleys and fallow beds. Improves tilth and suppresses weeds between cycles.',
  },
  {
    vendor: 'green-valley-supply', category: 'soil', name: 'Seedling Starter Mix 50L', sku: 'GVS-MIX-50',
    price: 52000, stock: 0, low: 10, moq: 1, unit: 'bag', image: 'category-soil.png',
    description: 'Fine-screened germination mix with coco coir, perlite, and compost. Balanced drainage for uniform seedling emergence.',
  },
  {
    vendor: 'green-valley-supply', category: 'soil', name: 'Vermicast Soil Conditioner 20kg', sku: 'GVS-CAST-20',
    price: 69000, stock: 75, low: 15, moq: 1, unit: 'bag', image: 'fertilizer-organic.jpg',
    description: 'Concentrated worm castings for transplant shock recovery and microbial inoculation. Low odor and ready to blend.',
  },
  {
    vendor: 'green-valley-supply', category: 'seeds', name: 'Lettuce Seed Pack 250g', sku: 'GVS-LET-250',
    price: 42000, stock: 28, low: 10, moq: 1, unit: 'pack', image: 'product-lettuce-seeds.svg',
    description: 'Heat-tolerant loose-leaf lettuce blend for lowland production. Uniform leaves and strong bolt resistance.',
  },
  {
    vendor: 'harvest-tools-co', category: 'tools', name: 'Professional Garden Tool Set (5pc)', sku: 'HTC-SET-5',
    price: 385000, compare: 420000, stock: 18, low: 5, moq: 1, unit: 'set', image: 'product-tool-set-5pc.svg',
    description: 'Forged stainless-steel hand tools with ash handles. Includes trowel, transplanter, cultivator, weeder, and pruner.',
  },
  {
    vendor: 'harvest-tools-co', category: 'tools', name: 'Heavy-Duty Pruning Shears', sku: 'HTC-PRUNE-01',
    price: 145000, stock: 32, low: 8, moq: 1, unit: 'piece', image: 'tool-pruning.jpg',
    description: 'Bypass pruner with replaceable blade and adjustable tension. Rated for 25mm branches and daily commercial use.',
  },
  {
    vendor: 'harvest-tools-co', category: 'tools', name: 'Galvanized Watering Can 10L', sku: 'HTC-CAN-10',
    price: 98000, stock: 7, low: 10, moq: 1, unit: 'piece', image: 'tool-watering-can.png',
    description: 'Powder-coated galvanized steel can with a removable brass rose. Balanced handle for nursery hand-watering.',
  },
  {
    vendor: 'harvest-tools-co', category: 'tools', name: 'Knapsack Sprayer 16L', sku: 'HTC-SPRAY-16',
    price: 420000, stock: 12, low: 5, moq: 1, unit: 'unit', image: 'product-sprayer-16l.svg',
    description: 'Commercial knapsack sprayer with viton seals and four nozzle options. Comfortable harness for long field days.',
  },
  {
    vendor: 'harvest-tools-co', category: 'irrigation', name: 'Drip Irrigation Starter Kit 50m', sku: 'HTC-DRIP-50',
    price: 560000, stock: 9, low: 5, moq: 1, unit: 'kit', image: 'irrigation-aeroponic.jpg',
    description: 'Complete 50-meter drip line kit with filter, pressure regulator, connectors, and 100 emitters. For beds up to 500m².',
  },
  {
    vendor: 'harvest-tools-co', category: 'irrigation', name: 'Aeroponic Tower System 36-Port', sku: 'HTC-TOWER-36',
    price: 1890000, stock: 3, low: 3, moq: 1, unit: 'unit', image: 'irrigation-tower.jpg',
    description: 'Vertical aeroponic growing tower with 36 planting ports, submersible pump, and timer. Ideal for controlled-environment production.',
  },
  {
    vendor: 'harvest-tools-co', category: 'irrigation', name: 'Adjustable Garden Hose 30m', sku: 'HTC-HOSE-30',
    price: 189000, stock: 25, low: 8, moq: 1, unit: 'piece', image: 'tool-garden.jpg',
    description: 'Reinforced 30-meter hose with brass fittings and an eight-pattern spray nozzle. Kink-resistant under pressure.',
  },
  {
    vendor: 'harvest-tools-co', category: 'tools', name: 'Steel Hand Trowel', sku: 'HTC-TROWEL-01',
    price: 38000, stock: 80, low: 20, moq: 5, unit: 'piece', image: 'tool-garden.jpg',
    description: 'One-piece stainless trowel with depth markings and a comfortable grip. Built for transplanting at scale.',
  },
  {
    vendor: 'terragrow-solutions', category: 'protection', name: 'Bio-Organic Foliar Spray 1L', sku: 'TGS-FOLIAR-1',
    price: 72000, stock: 28, low: 10, moq: 1, unit: 'bottle', image: 'category-protection.png',
    description: 'Microbial foliar feed that improves nutrient uptake and leaf vigor. Compatible with most integrated pest programs.',
  },
  {
    vendor: 'terragrow-solutions', category: 'protection', name: 'Crop Shield Neem Spray 5L', sku: 'TGS-NEEM-5',
    price: 165000, stock: 6, low: 10, moq: 1, unit: 'bottle', image: 'protection-field-spray.jpg',
    description: 'Cold-pressed neem oil concentrate with emulsifier. Controls soft-bodied insects and powdery mildew.',
  },
  {
    vendor: 'terragrow-solutions', category: 'nursery', name: 'Tomato Grafted Seedlings (10)', sku: 'TGS-TOM-10',
    price: 110000, stock: 40, low: 15, moq: 1, unit: 'tray', image: 'nursery-tomato.jpg',
    description: 'Grafted tomato seedlings on bacterial-wilt-resistant rootstock. Uniform caliper and ready for field transplant.',
  },
  {
    vendor: 'terragrow-solutions', category: 'nursery', name: 'Lettuce Seedlings Tray (50)', sku: 'TGS-LET-50',
    price: 135000, stock: 15, low: 10, moq: 1, unit: 'tray', image: 'category-nursery.png',
    description: 'Plug-raised lettuce seedlings with strong roots and three true leaves. Available in green and red leaf blends.',
  },
  {
    vendor: 'terragrow-solutions', category: 'nursery', name: 'Pepper Seedlings (25)', sku: 'TGS-PEP-25',
    price: 98000, stock: 22, low: 10, moq: 1, unit: 'tray', image: 'category-nursery.png',
    description: 'Vigorous bell pepper seedlings hardened for field conditions. Grown in sterile media with controlled fertigation.',
  },
  {
    vendor: 'terragrow-solutions', category: 'protection', name: 'Bio-Fungicide Concentrate 500ml', sku: 'TGS-FUNG-500',
    price: 89000, stock: 11, low: 8, moq: 1, unit: 'bottle', image: 'category-protection.png',
    description: 'Broad-spectrum biological fungicide for damping-off and leaf spot. Zero pre-harvest interval when used as directed.',
  },
  {
    vendor: 'terragrow-solutions', category: 'protection', name: 'Organic Pest Trap Pack (20)', sku: 'TGS-TRAP-20',
    price: 46000, stock: 50, low: 15, moq: 1, unit: 'pack', image: 'protection-field-spray.jpg',
    description: 'Yellow and blue sticky traps for thrips, whitefly, and leafminer monitoring. Weather-resistant adhesive.',
  },
  {
    vendor: 'packnest-industrial', category: 'packaging', name: 'Biodegradable Nursery Bags (100)', sku: 'PNI-BAG-100',
    price: 56000, stock: 150, low: 30, moq: 1, unit: 'pack', image: 'packaging-nursery-bags.jpg',
    description: 'Plantable nursery bags made from recycled kraft and cornstarch. Roots air-prune naturally without plastic waste.',
  },
  {
    vendor: 'packnest-industrial', category: 'packaging', name: 'Seedling Grow Bags 5L (50)', sku: 'PNI-GROW-50',
    price: 72000, stock: 10, low: 15, moq: 2, unit: 'pack', image: 'packaging-nursery-bags.jpg',
    description: 'Durable non-woven grow bags with reinforced seams and drainage. Reusable for three to five production cycles.',
  },
  {
    vendor: 'packnest-industrial', category: 'packaging', name: 'Produce Crate Liners (50)', sku: 'PNI-LINER-50',
    price: 84000, stock: 35, low: 10, moq: 1, unit: 'pack', image: 'farmer-harvest.jpg',
    description: 'Food-safe absorbent liners for harvest crates. Reduces bruising and extends shelf life during transport.',
  },
  {
    vendor: 'packnest-industrial', category: 'packaging', name: 'Kraft Seed Envelopes (100)', sku: 'PNI-ENV-100',
    price: 39000, stock: 5, low: 10, moq: 5, unit: 'pack', image: 'category-seeds.png',
    description: 'Printable kraft envelopes with moisture barrier. Sized for retail seed packets and sample distribution.',
  },
  {
    vendor: 'packnest-industrial', category: 'packaging', name: 'Compostable Plant Pots (200)', sku: 'PNI-POT-200',
    price: 128000, stock: 0, low: 20, moq: 1, unit: 'pack', image: 'category-nursery.png',
    description: 'Plantable fiber pots for nursery production and direct sales. Certified compostable and plastic-free.',
  },
  {
    vendor: 'packnest-industrial', category: 'packaging', name: 'Recycled Seedling Trays (50)', sku: 'PNI-TRAY-50',
    price: 94000, stock: 18, low: 10, moq: 1, unit: 'pack', image: 'packaging-nursery-bags.jpg',
    description: 'Rigid recycled-PP trays with 72 cells and reinforced rims. Compatible with standard nursery racks.',
  },
  {
    vendor: 'harvest-tools-co', category: 'tools', name: 'Smart Soil Moisture Meter', sku: 'HTC-METER-01',
    price: 132000, stock: 0, low: 5, moq: 1, unit: 'piece', image: 'tool-garden.jpg', status: 'draft',
    description: 'Bluetooth soil moisture and temperature probe with a mobile dashboard. Draft listing pending field validation.',
  },
];

const REVIEW_TITLES = [
  'Consistent quality, reorder ready',
  'Strong results in our nursery',
  'Good value for bulk orders',
  'Reliable supplier and packaging',
  'Exactly as described',
  'Our team will order again',
  'Great addition to our program',
];

const REVIEW_BODIES = [
  'Arrived well packed and the batch quality was consistent. We used it across two greenhouse cycles with good results.',
  'The team appreciated the clear labeling and fast dispatch. Performance matched the spec sheet.',
  'We tested this on a small block first and have already placed a larger order. Solid product for the price.',
  'Good communication from the vendor and the delivery arrived ahead of schedule.',
  'Works well in our standard protocol. We would like to see larger pack sizes in the future.',
  'The quality is noticeably better than our previous supplier. Stock levels were accurate.',
  'A dependable input for our weekly production schedule. No issues with the last three deliveries.',
];

const PAYMENT_METHODS = ['bank_transfer', 'cash_on_delivery'];
const SHIPPING_CITIES = [
  'Quezon City, Metro Manila',
  'Cebu City, Cebu',
  'Davao City, Davao del Sur',
  'Baguio City, Benguet',
  'Iloilo City, Iloilo',
  'San Fernando, Pampanga',
  'Santa Rosa, Laguna',
  'Bacolod City, Negros Occidental',
];

export function seedDatabase({ force = false } = {}) {
  const db = getDb();
  const existing = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (existing.count > 0 && !force) return { seeded: false };

  if (force) {
    db.exec(`
      DELETE FROM audit_logs;
      DELETE FROM notifications;
      DELETE FROM reviews;
      DELETE FROM order_events;
      DELETE FROM order_items;
      DELETE FROM orders;
      DELETE FROM cart_items;
      DELETE FROM carts;
      DELETE FROM stock_movements;
      DELETE FROM products;
      DELETE FROM categories;
      DELETE FROM vendors;
      DELETE FROM sessions;
      DELETE FROM users;
    `);
  }

  const passwordHashes = new Map();
  for (const user of USERS) {
    passwordHashes.set(user.email, hashPassword('demo1234'));
  }

  return withTransaction((conn) => {
    const insertUser = conn.prepare(
      `INSERT INTO users (email, password_hash, name, role, company_name, phone)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const userIds = new Map();
    for (const user of USERS) {
      const info = insertUser.run(
        user.email,
        passwordHashes.get(user.email),
        user.name,
        user.role,
        user.company,
        user.role === 'customer' ? '+63 917 000 0000' : null
      );
      userIds.set(user.email, Number(info.lastInsertRowid));
    }

    const insertVendor = conn.prepare(
      `INSERT INTO vendors (user_id, name, slug, description, location, status)
       VALUES (?, ?, ?, ?, ?, 'active')`
    );
    const vendorIds = new Map();
    for (const vendor of VENDORS) {
      const info = insertVendor.run(
        userIds.get(vendor.email),
        vendor.name,
        vendor.slug,
        vendor.description,
        vendor.location
      );
      vendorIds.set(vendor.slug, Number(info.lastInsertRowid));
    }

    const insertCategory = conn.prepare(
      'INSERT INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)'
    );
    const categoryIds = new Map();
    for (const category of CATEGORIES) {
      const info = insertCategory.run(category.name, category.slug, category.icon, category.description);
      categoryIds.set(category.slug, Number(info.lastInsertRowid));
    }

    const insertProduct = conn.prepare(
      `INSERT INTO products
       (vendor_id, category_id, name, slug, description, sku, price_cents, compare_at_cents,
        stock, low_stock_threshold, min_order_qty, unit, image_url, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const productRows = [];
    const productIds = new Map();
    for (const product of PRODUCTS) {
      const createdAt = isoDateDaysAgo(110, 9);
      const info = insertProduct.run(
        vendorIds.get(product.vendor),
        categoryIds.get(product.category),
        product.name,
        slugify(product.name),
        product.description,
        product.sku,
        product.price,
        product.compare || null,
        product.stock,
        product.low,
        product.moq,
        product.unit,
        `/static/images/${product.image}`,
        product.status || 'active',
        createdAt,
        createdAt
      );
      const id = Number(info.lastInsertRowid);
      productIds.set(product.sku, id);
      productRows.push({ ...product, id });
    }

    const customers = USERS.filter((user) => user.role === 'customer');
    const activeProducts = productRows.filter((product) => (product.status || 'active') === 'active');
    const productsByVendor = new Map();
    for (const product of activeProducts) {
      if (!productsByVendor.has(product.vendor)) productsByVendor.set(product.vendor, []);
      productsByVendor.get(product.vendor).push(product);
    }

    const insertOrder = conn.prepare(
      `INSERT INTO orders
       (order_number, customer_id, vendor_id, status, shipping_cents, payment_method,
        shipping_name, shipping_phone, shipping_address, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertOrderItem = conn.prepare(
      `INSERT INTO order_items (order_id, product_id, unit_price_cents, quantity)
       VALUES (?, ?, ?, ?)`
    );
    const insertOrderEvent = conn.prepare(
      'INSERT INTO order_events (order_id, actor_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)'
    );

    const orderItemsForStock = [];
    const orders = [];
    let sequence = 0;

    for (let daysAgo = 89; daysAgo >= 0; daysAgo -= 1) {
      const ordersToday = daysAgo < 10 ? between(0, 4) : between(0, 3);
      for (let index = 0; index < ordersToday; index += 1) {
        const vendorSlug = pick(VENDORS).slug;
        const vendorProducts = productsByVendor.get(vendorSlug) || [];
        if (!vendorProducts.length) continue;

        const itemCount = between(1, Math.min(4, vendorProducts.length));
        const selected = [];
        const used = new Set();
        while (selected.length < itemCount) {
          const candidate = pick(vendorProducts);
          if (used.has(candidate.id)) continue;
          used.add(candidate.id);
          selected.push(candidate);
        }

        const status = daysAgo <= 1
          ? pick(['pending', 'processing', 'processing'])
          : daysAgo <= 5
            ? pick(['processing', 'shipped', 'shipped'])
            : daysAgo <= 12
              ? pick(['shipped', 'completed', 'completed'])
              : chance(0.94)
                ? 'completed'
                : 'cancelled';

        const createdAt = isoDateDaysAgo(daysAgo, between(8, 18));
        const datePart = createdAt.slice(0, 10).replaceAll('-', '');
        sequence += 1;
        const orderNumber = `VRD-${datePart}-${String(sequence).padStart(4, '0')}`;
        const customer = index % 3 === 0
          ? USERS.find((user) => user.email === 'customer@demo.com')
          : pick(customers);
        const customerId = userIds.get(customer.email);
        const vendorId = vendorIds.get(vendorSlug);

        let subtotal = 0;
        const items = selected.map((product) => {
          const quantity = Math.max(product.moq, between(1, 6));
          subtotal += product.price * quantity;
          return { product, quantity };
        });
        const shippingCents = subtotal >= 500000 ? 0 : 25000;
        const city = pick(SHIPPING_CITIES);
        const info = insertOrder.run(
          orderNumber,
          customerId,
          vendorId,
          status,
          shippingCents,
          pick(PAYMENT_METHODS),
          customer.name,
          '+63 917 555 0100',
          `${between(10, 250)} Rizal Street, ${city}`,
          chance(0.18) ? 'Please call the warehouse before delivery.' : null,
          createdAt,
          createdAt
        );
        const orderId = Number(info.lastInsertRowid);
        orders.push({ id: orderId, orderNumber, vendorId, customerId, status, createdAt, items });

        for (const item of items) {
          insertOrderItem.run(orderId, item.product.id, item.product.price, item.quantity);
          if (status !== 'cancelled') {
            orderItemsForStock.push({
              orderId,
              productId: item.product.id,
              quantity: item.quantity,
              createdAt,
            });
          }
        }
        insertOrderEvent.run(orderId, customerId, 'pending', 'Order placed by customer.', createdAt);
        if (status !== 'pending') {
          insertOrderEvent.run(
            orderId,
            null,
            status,
            status === 'cancelled' ? 'Order cancelled.' : 'Status updated by vendor.',
            createdAt
          );
        }
      }
    }

    // Stock ledger: current stock + units sold = opening stock.
    const soldByProduct = new Map();
    for (const entry of orderItemsForStock) {
      soldByProduct.set(entry.productId, (soldByProduct.get(entry.productId) || 0) + entry.quantity);
    }

    const insertMovement = conn.prepare(
      `INSERT INTO stock_movements (product_id, delta, reason, reference_type, reference_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const product of productRows) {
      const sold = soldByProduct.get(product.id) || 0;
      const opening = product.stock + sold;
      if (opening > 0) {
        insertMovement.run(
          product.id,
          opening,
          'initial',
          null,
          null,
          'Opening stock imported during platform onboarding.',
          isoDateDaysAgo(120, 8)
        );
      }
    }
    for (const entry of orderItemsForStock) {
      insertMovement.run(
        entry.productId,
        -entry.quantity,
        'order',
        'order',
        entry.orderId,
        'Stock reserved and deducted at checkout.',
        entry.createdAt
      );
    }

    // Verified reviews from completed orders.
    const completedByProduct = new Map();
    for (const order of orders) {
      if (order.status !== 'completed') continue;
      for (const item of order.items) {
        if (!completedByProduct.has(item.product.id)) completedByProduct.set(item.product.id, []);
        const list = completedByProduct.get(item.product.id);
        if (!list.some((entry) => entry.customerId === order.customerId)) {
          list.push({ customerId: order.customerId, orderId: order.id, createdAt: order.createdAt });
        }
      }
    }

    const insertReview = conn.prepare(
      `INSERT INTO reviews (product_id, customer_id, order_id, rating, title, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const seededReviews = [];
    for (const product of productRows) {
      const candidates = (completedByProduct.get(product.id) || []).slice(0, 4);
      if (!candidates.length) continue;
      let added = 0;
      for (const candidate of candidates) {
        if (added > 0 && !chance(0.72)) continue;
        const rating = chance(0.55) ? 5 : chance(0.7) ? 4 : 3;
        const title = pick(REVIEW_TITLES);
        const body = pick(REVIEW_BODIES);
        insertReview.run(
          product.id,
          candidate.customerId,
          candidate.orderId,
          rating,
          title,
          body,
          candidate.createdAt
        );
        seededReviews.push({
          productId: product.id,
          productName: product.name,
          vendorSlug: product.vendor,
          customerId: candidate.customerId,
          customerName: USERS.find((user) => userIds.get(user.email) === candidate.customerId)?.name || 'A buyer',
          rating,
          createdAt: candidate.createdAt,
        });
        added += 1;
      }
    }

    // Every buyer account gets a realistic demo cart.
    const insertCart = conn.prepare('INSERT INTO carts (customer_id) VALUES (?)');
    const cartIds = new Map();
    for (const customer of customers) {
      const info = insertCart.run(userIds.get(customer.email));
      cartIds.set(customer.email, Number(info.lastInsertRowid));
    }
    const demoCartPlans = {
      'customer@demo.com': [['GVS-ORG-50', 1], ['HTC-CAN-10', 1], ['TGS-TOM-10', 1]],
      'customer2@demo.com': [['GVS-VERMI-25', 1], ['HTC-PRUNE-01', 1], ['PNI-TRAY-50', 1]],
      'customer3@demo.com': [['GVS-TOM-500', 2], ['TGS-FOLIAR-1', 1]],
      'customer4@demo.com': [['HTC-DRIP-50', 1], ['PNI-BAG-100', 2], ['TGS-TRAP-20', 1]],
      'customer5@demo.com': [['GVS-CAST-20', 2], ['HTC-SPRAY-16', 1], ['TGS-LET-50', 1]],
      'customer6@demo.com': [['PNI-LINER-50', 1], ['GVS-LET-250', 3], ['HTC-HOSE-30', 1]],
    };
    const insertCartItem = conn.prepare(
      'INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)'
    );
    let cartLines = 0;
    for (const customer of customers) {
      const cartId = cartIds.get(customer.email);
      for (const [sku, quantity] of demoCartPlans[customer.email] || []) {
        const productId = productIds.get(sku);
        if (!productId) continue;
        insertCartItem.run(cartId, productId, quantity);
        cartLines += 1;
      }
    }

    // Every account gets notifications tied to its own seeded activity.
    const insertNotification = conn.prepare(
      'INSERT INTO notifications (user_id, type, title, message, link, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    let notificationCount = 0;
    const notify = (userId, type, title, message, link, isRead, createdAt) => {
      insertNotification.run(userId, type, title, message, link, isRead, createdAt);
      notificationCount += 1;
    };

    const activeProductCount = productRows.filter((product) => (product.status || 'active') === 'active').length;
    const adminUserId = userIds.get('admin@demo.com');
    notify(
      adminUserId,
      'order',
      'Marketplace activity',
      `${orders.length} orders are recorded across ${VENDORS.length} active suppliers.`,
      '#/admin/orders',
      0,
      isoDateDaysAgo(0, 8)
    );
    notify(
      adminUserId,
      'account',
      'Supplier accounts active',
      `${VENDORS.length} supplier accounts are active with ${activeProductCount} products listed.`,
      '#/admin/vendors',
      1,
      isoDateDaysAgo(1, 11)
    );

    for (const vendor of VENDORS) {
      const vendorUserId = userIds.get(vendor.email);
      const vendorId = vendorIds.get(vendor.slug);
      const vendorOrders = orders.filter((order) => order.vendorId === vendorId);
      const latestOrder = vendorOrders[vendorOrders.length - 1];
      if (latestOrder) {
        notify(
          vendorUserId,
          'order',
          'New order received',
          `Order ${latestOrder.orderNumber} is ${latestOrder.status}.`,
          '#/vendor/orders',
          0,
          latestOrder.createdAt
        );
      }

      const lowStock = productRows.find((product) =>
        product.vendor === vendor.slug
        && (product.status || 'active') === 'active'
        && product.stock > 0
        && product.stock <= product.low
      );
      if (lowStock) {
        notify(
          vendorUserId,
          'low_stock',
          `${lowStock.name} is running low`,
          `Only ${lowStock.stock} ${lowStock.unit}${lowStock.stock === 1 ? '' : 's'} remain against a threshold of ${lowStock.low}.`,
          '#/vendor/inventory',
          0,
          isoDateDaysAgo(0, 9)
        );
      }

      const review = seededReviews.find((entry) => entry.vendorSlug === vendor.slug);
      if (review) {
        notify(
          vendorUserId,
          'review',
          'New verified review',
          `${review.customerName} rated ${review.productName} ${review.rating} out of 5.`,
          `#/product/${review.productId}`,
          1,
          review.createdAt
        );
      }
    }

    for (const customer of customers) {
      const customerUserId = userIds.get(customer.email);
      const customerOrders = orders.filter((order) => order.customerId === customerUserId);
      const latestOrder = customerOrders[customerOrders.length - 1];
      if (latestOrder) {
        const title = latestOrder.status === 'shipped'
          ? 'Your order is on the way'
          : latestOrder.status === 'completed'
            ? 'Your order is complete'
            : latestOrder.status === 'cancelled'
              ? 'Your order was cancelled'
              : latestOrder.status === 'processing'
                ? 'Your order is being prepared'
                : 'Order received';
        notify(
          customerUserId,
          'order_status',
          title,
          `Order ${latestOrder.orderNumber} is currently ${latestOrder.status}.`,
          '#/orders',
          0,
          latestOrder.createdAt
        );
      }

      const completed = [...customerOrders].reverse().find((order) => order.status === 'completed');
      if (completed) {
        const item = completed.items[0];
        notify(
          customerUserId,
          'review',
          'Share your verified review',
          `Review ${item.product.name} from order ${completed.orderNumber}.`,
          `#/product/${item.product.id}`,
          1,
          isoDateDaysAgo(1, 10)
        );
      }
    }

    return {
      seeded: true,
      orders: orders.length,
      products: productRows.length,
      carts: customers.length,
      cartLines,
      notifications: notificationCount,
    };
  });
}

export function resetAndSeed() {
  return seedDatabase({ force: true });
}
