/**
 * node scripts/make-import-template.ts
 *
 * Writes public/templates/products-import.xlsx, the sample file offered on
 * the admin "Product import" page: the five columns of the import format
 * (src/modules/catalog/domain/product-import.ts, first name of each column
 * in IMPORT_HEADERS) on the first sheet, and a short guide on the second.
 * Run it again after changing the columns.
 */
import { writeFileSync } from "node:fs";
import { writeXlsx } from "../src/lib/xlsx/index.ts";

const header = ["کد کالا", "اسم محصول", "اسم انگلیسی محصول", "دسته بندی", "قیمت به تومان"];

const guide = [
  ["راهنمای فایل ورود گروهی کالا"],
  [""],
  ["محصولات را از ردیف دوم برگه «کالاها» وارد کنید. ردیف اول (نام ستون‌ها) را تغییر ندهید."],
  ["کد کالا: الزامی. اگر کالایی با همین کد در سایت باشد، همان کالا به‌روز می‌شود؛ وگرنه کالای تازه (پیش‌نویس) ساخته می‌شود."],
  ["اسم محصول و اسم انگلیسی محصول: اختیاری. خانه خالی، خالی می‌ماند و در کالای موجود مقدار قبلی دست نمی‌خورد."],
  ["دسته بندی: نام یکی از دسته‌های سایت، مثل «لوازم مصرفی موتورسیکلت»، «لوازم بدنه موتور سیکلت» یا «اکسسوری ها». اگر پیدا نشود، کالا بدون دسته وارد و در گزارش اعلام می‌شود."],
  ["قیمت به تومان: فقط عدد، مثلاً 120000 یا ۱۲۰٬۰۰۰. خالی: کالا بدون قیمت می‌ماند."],
  ["کالاهای تازه پیش‌نویس می‌مانند؛ عکس، موجودی و بقیه جزئیات را در بخش محصولات پنل مدیریت کامل و منتشر کنید."],
  ["پیش از وارد شدن، گزارش بررسی فایل نمایش داده می‌شود و تا تأیید نکنید چیزی تغییر نمی‌کند."],
];

const bytes = writeXlsx([
  { name: "کالاها", rows: [header], widths: [18, 40, 34, 30, 18], rtl: true, header: true },
  { name: "راهنما", rows: guide, widths: [140], rtl: true },
]);
writeFileSync(new URL("../public/templates/products-import.xlsx", import.meta.url), bytes);
console.log(`products-import.xlsx: ${bytes.length} bytes`);
