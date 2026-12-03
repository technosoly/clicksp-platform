/**
 * Offline Persian → English for product, category and option names.
 *
 * No foreign service is called (they are unreachable or paid from Iranian
 * hosting): a glossary of motorcycle-parts terms is matched longest phrase
 * first, and any word it doesn't know is written in Latin letters. The result
 * is a starting point the admin can correct by hand. Pure, no I/O.
 */
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";

/** Persian phrase (normalized, single spaces) → English. Longer phrases win. */
const GLOSSARY: Record<string, string> = {
  // Engine
  "موتور": "Engine",
  "موتورسیکلت": "Motorcycle",
  "موتور سیکلت": "Motorcycle",
  "روغن": "Oil",
  "روغن موتور": "Engine Oil",
  "روغن ترمز": "Brake Fluid",
  "روغن کمک": "Fork Oil",
  "روغن گیربکس": "Gear Oil",
  "روغن دنده": "Gear Oil",
  "فیلتر": "Filter",
  "فیلتر روغن": "Oil Filter",
  "فیلتر هوا": "Air Filter",
  "فیلتر بنزین": "Fuel Filter",
  "شمع": "Spark Plug",
  "وایر شمع": "Spark Plug Wire",
  "سرشمع": "Spark Plug Cap",
  "سر شمع": "Spark Plug Cap",
  "پیستون": "Piston",
  "رینگ": "Ring",
  "رینگ پیستون": "Piston Ring",
  "گژن پین": "Piston Pin",
  "سیلندر": "Cylinder",
  "سرسیلندر": "Cylinder Head",
  "سر سیلندر": "Cylinder Head",
  "واشر": "Gasket",
  "واشر سرسیلندر": "Cylinder Head Gasket",
  "واشر سر سیلندر": "Cylinder Head Gasket",
  "سوپاپ": "Valve",
  "میل سوپاپ": "Camshaft",
  "اسبک": "Rocker Arm",
  "تایمینگ": "Timing",
  "زنجیر تایم": "Timing Chain",
  "تایم": "Timing",
  "میل لنگ": "Crankshaft",
  "شاتون": "Connecting Rod",
  "یاتاقان": "Bearing",
  "بلبرینگ": "Ball Bearing",
  "کاسه نمد": "Oil Seal",
  "اورینگ": "O-Ring",
  "کاربراتور": "Carburetor",
  "انژکتور": "Injector",
  "سوزن": "Needle",
  "ژیگلور": "Jet",
  "پمپ": "Pump",
  "پمپ بنزین": "Fuel Pump",
  "پمپ روغن": "Oil Pump",
  "رادیاتور": "Radiator",
  "فن": "Fan",
  "ترموستات": "Thermostat",
  "اگزوز": "Exhaust",
  "منبع اگزوز": "Muffler",
  "صدا خفه کن": "Muffler",
  "استارت": "Starter",
  "استارت پایی": "Kick Starter",
  "هندل": "Kick Starter",
  "دینام": "Stator",
  "دینام استارت": "Starter Motor",
  "آرمیچر": "Armature",
  "مغناطیس": "Magneto",
  "کلاچ": "Clutch",
  "صفحه کلاچ": "Clutch Plate",
  "دیسک کلاچ": "Clutch Disc",
  "کابل کلاچ": "Clutch Cable",
  "دسته کلاچ": "Clutch Lever",
  "گیربکس": "Gearbox",
  "دنده": "Gear",
  "پدال دنده": "Gear Shift Pedal",
  "زنجیر": "Chain",
  "زنجیر و چرخ زنجیر": "Chain and Sprocket",
  "چرخ زنجیر": "Sprocket",
  "گردونه": "Sprocket",
  "دیسک": "Disc",
  "بنزین": "Fuel",
  "باک": "Fuel Tank",
  "باک بنزین": "Fuel Tank",
  "در باک": "Fuel Cap",
  "شیر بنزین": "Fuel Tap",
  "شلنگ": "Hose",
  "شیلنگ": "Hose",
  "شلنگ بنزین": "Fuel Hose",
  "شیلنگ بنزین": "Fuel Hose",
  "واتر پمپ": "Water Pump",
  "ضد یخ": "Coolant",
  // Brakes and wheels
  "ترمز": "Brake",
  "لنت": "Brake Pad",
  "لنت ترمز": "Brake Pad",
  "لنت جلو": "Front Brake Pad",
  "لنت عقب": "Rear Brake Pad",
  "لنت دیسکی": "Disc Brake Pad",
  "لنت کفشکی": "Brake Shoe",
  "کفشک": "Brake Shoe",
  "دیسک ترمز": "Brake Disc",
  "کالیپر": "Caliper",
  "پمپ ترمز": "Brake Master Cylinder",
  "کابل ترمز": "Brake Cable",
  "دسته ترمز": "Brake Lever",
  "پدال ترمز": "Brake Pedal",
  "چرخ": "Wheel",
  "رینگ چرخ": "Wheel Rim",
  "طوقه": "Rim",
  "پره": "Spoke",
  "توپی": "Hub",
  "تایر": "Tire",
  "لاستیک": "Tire",
  "تیوب": "Inner Tube",
  "تیوبلس": "Tubeless",
  "لاستیک جلو": "Front Tire",
  "لاستیک عقب": "Rear Tire",
  "کمک": "Shock Absorber",
  "کمک فنر": "Shock Absorber",
  "کمک جلو": "Front Fork",
  "کمک عقب": "Rear Shock",
  "دوشاخ": "Fork",
  "دو شاخ": "Fork",
  "فنر": "Spring",
  "پلوس": "CV Joint",
  "محور": "Axle",
  "اکسل": "Axle",
  "جک": "Stand",
  "جک بغل": "Side Stand",
  "جک وسط": "Center Stand",
  // Electrical
  "باتری": "Battery",
  "برق": "Electrical",
  "سیم": "Wire",
  "سیم کشی": "Wiring Harness",
  "دسته سیم": "Wiring Harness",
  "فیوز": "Fuse",
  "رله": "Relay",
  "سی دی آی": "CDI",
  "کوئل": "Ignition Coil",
  "سوئیچ": "Ignition Switch",
  "سوییچ": "Ignition Switch",
  "قفل": "Lock",
  "چراغ": "Light",
  "چراغ جلو": "Headlight",
  "چراغ عقب": "Tail Light",
  "چراغ خطر": "Tail Light",
  "راهنما": "Turn Signal",
  "چراغ راهنما": "Turn Signal",
  "لامپ": "Bulb",
  "ال ای دی": "LED",
  "بوق": "Horn",
  "آمپر": "Gauge",
  "کیلومتر": "Speedometer",
  "کیلومتر شمار": "Speedometer",
  "دور موتور": "Tachometer",
  "کابل کیلومتر": "Speedometer Cable",
  "شارژر": "Charger",
  "آفتامات": "Regulator Rectifier",
  "آفتاماتیک": "Regulator Rectifier",
  "سنسور": "Sensor",
  // Body and controls
  "بدنه": "Body",
  "قاب": "Cover",
  "کاور": "Cover",
  "گلگیر": "Fender",
  "گلگیر جلو": "Front Fender",
  "گلگیر عقب": "Rear Fender",
  "زین": "Seat",
  "صندلی": "Seat",
  "روکش": "Cover",
  "روکش زین": "Seat Cover",
  "آینه": "Mirror",
  "آیینه": "Mirror",
  "فرمان": "Handlebar",
  "دسته": "Handle",
  "دسته گاز": "Throttle Grip",
  "گاز": "Throttle",
  "کابل گاز": "Throttle Cable",
  "کابل": "Cable",
  "دستگیره": "Grip",
  "رکاب": "Footrest",
  "پایی": "Foot",
  "شاسی": "Frame",
  "قاب زنجیر": "Chain Guard",
  "باربند": "Luggage Rack",
  "جعبه": "Box",
  "باکس": "Box",
  "پلاک": "License Plate",
  "شیشه": "Windshield",
  "شیشه جلو": "Windshield",
  "برچسب": "Sticker",
  "استیکر": "Sticker",
  "پیچ": "Bolt",
  "مهره": "Nut",
  "پیچ و مهره": "Bolts and Nuts",
  "بست": "Clamp",
  "لاستیکی": "Rubber",
  // Rider gear and accessories
  "کلاه": "Helmet",
  "کلاه کاسکت": "Helmet",
  "کاسکت": "Helmet",
  "دستکش": "Gloves",
  "کاپشن": "Jacket",
  "شلوار": "Pants",
  "چکمه": "Boots",
  "کفش": "Shoes",
  "عینک": "Goggles",
  "زانوبند": "Knee Guard",
  "آرنج بند": "Elbow Guard",
  "بادگیر": "Windbreaker",
  "بارانی": "Raincoat",
  "دزدگیر": "Alarm",
  "ردیاب": "GPS Tracker",
  "نگهدارنده موبایل": "Phone Holder",
  "پایه موبایل": "Phone Holder",
  "لوازم جانبی": "Accessories",
  "لوازم": "Parts",
  "لوازم یدکی": "Spare Parts",
  "قطعات": "Parts",
  "قطعه": "Part",
  "لوازم مصرفی": "Consumables",
  "مصرفی": "Consumable",
  "ابزار": "Tools",
  "آچار": "Wrench",
  "اسپری": "Spray",
  "اسپری زنجیر": "Chain Lube",
  "گریس": "Grease",
  "واکس": "Wax",
  "شامپو": "Shampoo",
  "تمیز کننده": "Cleaner",
  "پولیش": "Polish",
  "کیت": "Kit",
  "ست": "Set",
  "سری": "Set",
  "مجموعه": "Set",
  // Descriptors
  "جلو": "Front",
  "عقب": "Rear",
  "چپ": "Left",
  "راست": "Right",
  "بالا": "Upper",
  "پایین": "Lower",
  "داخلی": "Inner",
  "خارجی": "Outer",
  "اصلی": "Genuine",
  "اورجینال": "Original",
  "طرح": "Type",
  "مدل": "Model",
  "نو": "New",
  "استاندارد": "Standard",
  "اسپرت": "Sport",
  "سنگین": "Heavy",
  "سبک": "Light",
  "بزرگ": "Large",
  "کوچک": "Small",
  "متوسط": "Medium",
  "بلند": "Long",
  "کوتاه": "Short",
  "دیجیتال": "Digital",
  "برقی": "Electric",
  "دستی": "Manual",
  "اتوماتیک": "Automatic",
  "ضد آب": "Waterproof",
  "ضدآب": "Waterproof",
  "مخصوص": "for",
  "برای": "for",
  "با": "with",
  "بدون": "without",
  "و": "and",
  "یا": "or",
  "عدد": "pcs",
  "عددی": "pcs",
  "لیتر": "Liter",
  "لیتری": "Liter",
  "سی سی": "cc",
  "میلی متر": "mm",
  "اینچ": "inch",
  // Colours
  "رنگ": "Color",
  "مشکی": "Black",
  "سیاه": "Black",
  "سفید": "White",
  "قرمز": "Red",
  "آبی": "Blue",
  "سبز": "Green",
  "زرد": "Yellow",
  "نارنجی": "Orange",
  "طوسی": "Gray",
  "خاکستری": "Gray",
  "نقره ای": "Silver",
  "نقره‌ای": "Silver",
  "طلایی": "Gold",
  "قهوه ای": "Brown",
  "قهوه‌ای": "Brown",
  "بنفش": "Purple",
  "صورتی": "Pink",
  "کرم": "Cream",
  "سرمه ای": "Navy",
  "سرمه‌ای": "Navy",
  "کروم": "Chrome",
  "مات": "Matte",
  "براق": "Glossy",
  "شفاف": "Clear",
  "دودی": "Smoked",
  // Sizes
  "سایز": "Size",
  "فری سایز": "Free Size",
  // Common makes (names, not catalog data)
  "یاماها": "Yamaha",
  "هوندا": "Honda",
  "سوزوکی": "Suzuki",
  "کاوازاکی": "Kawasaki",
  "باجاج": "Bajaj",
  "پالس": "Pulsar",
  "پالسار": "Pulsar",
  "بنلی": "Benelli",
  "کی تی ام": "KTM",
  "ب ام و": "BMW",
  "بی ام و": "BMW",
  "دوکاتی": "Ducati",
  "هارلی": "Harley",
  "ویو": "Wave",
  "تریل": "Trail",
  "اسکوتر": "Scooter",
  "یامالوب": "Yamalube",
  "موتول": "Motul",
  "کاسترول": "Castrol",
  "شل": "Shell",
  "بهران": "Behran",
  "پارس": "Pars",
  "ایرانی": "Iranian",
  "چینی": "Chinese",
  "ژاپنی": "Japanese",
  "هندی": "Indian",
  "تایوانی": "Taiwanese",
  "ایتالیایی": "Italian",
};

const MAX_PHRASE_WORDS = 4;

const PERSIAN_LETTER = /[؀-ۿ]/;

const TRANSLIT: Record<string, string> = {
  "ا": "a", "آ": "a", "أ": "a", "إ": "e", "ب": "b", "پ": "p", "ت": "t", "ث": "s", "ج": "j", "چ": "ch",
  "ح": "h", "خ": "kh", "د": "d", "ذ": "z", "ر": "r", "ز": "z", "ژ": "zh", "س": "s", "ش": "sh", "ص": "s",
  "ض": "z", "ط": "t", "ظ": "z", "ع": "", "غ": "gh", "ف": "f", "ق": "gh", "ک": "k", "گ": "g", "ل": "l",
  "م": "m", "ن": "n", "ه": "h", "ة": "h", "ء": "", "ئ": "y", "ؤ": "o",
};
const VOWEL_LETTERS = new Set(["ا", "آ", "و", "ی"]);

/** One Persian word in Latin letters, e.g. "یامالوب" → "yamalub". */
export function transliterate(word: string): string {
  const chars = [...word];
  let out = "";
  chars.forEach((ch, i) => {
    const prev = chars[i - 1];
    const next = chars[i + 1];
    const first = i === 0;
    const last = i === chars.length - 1;
    if (ch === "و") {
      if (first) out += "v";
      else if (prev === "ا" || prev === "آ") out += "v";
      else if (next && VOWEL_LETTERS.has(next)) out += "v";
      else out += last ? "o" : "u";
      return;
    }
    if (ch === "ی") {
      if (first || (prev && (prev === "ا" || prev === "آ" || prev === "و"))) out += "y";
      else out += next && VOWEL_LETTERS.has(next) ? "y" : "i";
      return;
    }
    if (ch === "ه" && last && chars.length > 1) {
      out += "e";
      return;
    }
    if (ch === "ا" && first) {
      out += next && !VOWEL_LETTERS.has(next) && ["س", "ش", "ت", "پ"].includes(next) ? "e" : "a";
      return;
    }
    out += TRANSLIT[ch] ?? ch;
  });
  return out;
}

const titleCase = (word: string) => (word && /^[a-z]/.test(word) ? word[0]!.toUpperCase() + word.slice(1) : word);
const KEEP_LOWER = new Set(["for", "with", "without", "and", "or", "pcs", "cc", "mm", "inch"]);

function tokenize(text: string): string[] {
  // Half-spaces join a word's parts; we treat them as one word for lookup.
  return text
    .replace(/‌/g, " ")
    .replace(/[(),،؛;:«»"]/g, " $& ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Translates a Persian name to English. Latin words and numbers are kept as
 * they are (digits turned to ASCII); punctuation is kept. Returns "" for
 * empty input.
 */
export function translateFaToEn(input: string): string {
  const text = toEnDigits(normalizeForStorage(input ?? "")).trim();
  if (!text) return "";
  const tokens = tokenize(text);
  const words: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let matched = false;
    for (let n = Math.min(MAX_PHRASE_WORDS, tokens.length - i); n >= 1; n--) {
      const phrase = tokens.slice(i, i + n).join(" ");
      const hit = GLOSSARY[phrase];
      if (hit) {
        words.push(hit);
        i += n;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const token = tokens[i]!;
    i += 1;
    if (token === "،") words.push(",");
    else if (token === "؛") words.push(";");
    else if (token === "«" || token === "»") words.push('"');
    else if (PERSIAN_LETTER.test(token)) words.push(titleCase(transliterate(token)));
    else words.push(token);
  }
  const joined = words
    .map((w, index) => (index > 0 && KEEP_LOWER.has(w.toLowerCase()) ? w : w))
    .join(" ")
    .replace(/\s+([),;:])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+/g, " ")
    .trim();
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}
