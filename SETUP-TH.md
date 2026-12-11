# ตั้งค่าเข้าสู่ระบบ Nudee Store

ZIP นี้ใช้กับ Cloudflare Worker ชื่อ `nudeestore` ที่มีทั้งไฟล์หน้าเว็บและโค้ดฝั่ง Worker การอัปเฉพาะโฟลเดอร์ `public` จะเปิดหน้าตู้ได้ แต่หลังบ้านจะเข้าสู่ระบบไม่ได้

## ตั้งค่าใน Worker เดิม

เปิดเทอร์มินัลในโฟลเดอร์ `Nudeestore-main` ที่มีไฟล์ `wrangler.toml` ใช้บัญชี Cloudflare ที่เข้าถึง Worker เดิมได้ แล้วรันตามลำดับ

```sh
npx wrangler login
npx wrangler secret put ADMIN_PASSWORD
```

เมื่อถามค่า `ADMIN_PASSWORD` ให้กรอกรหัสที่กำหนดไว้ในแชท รหัสนี้เก็บเป็น Secret ฝั่ง Worker

บน macOS หรือ Linux ให้สร้างคีย์เซสชันแล้วส่งไปยัง Cloudflare โดยตรง

```sh
openssl rand -hex 32 | npx wrangler secret put ADMIN_SESSION_KEY
```

หากใช้ Cloudflare Dashboard ให้เลือก Worker `nudeestore` แล้วไปที่ **Settings → Variables and Secrets** เพิ่ม `ADMIN_PASSWORD` และ `ADMIN_SESSION_KEY` เป็นประเภท **Secret** โดยคีย์เซสชันควรเป็นค่าสุ่มอย่างน้อย 32 อักขระ

จากนั้น deploy จากโฟลเดอร์เดิมด้วยคำสั่งนี้

```sh
npx wrangler deploy
```

## ตรวจหลัง deploy

1. เปิดเว็บเดิมแล้วกด **หลังบ้าน** ใช้อีเมล `papamooniewifi@gmail.com` และรหัสที่ตั้งไว้
2. ลองใช้อีเมลอื่น ระบบต้องปฏิเสธ จากนั้นลองสร้างลิงก์จากบัญชีที่ถูกต้อง
3. กด **ออกจากระบบ** แล้วกด **หลังบ้าน** อีกครั้ง ระบบต้องขอรหัสใหม่
4. เปิดลิงก์ลูกค้าเดิมผ่านเบราว์เซอร์เดิมเพื่อเช็กสิทธิ์คงเหลือ ลิงก์และประวัติยังใช้รูปแบบเดิมและผูกกับเบราว์เซอร์บนโดเมนเดิม

การเข้าสู่ระบบคุ้มครองหลังบ้านและ API สร้างลิงก์ ส่วนการใช้สิทธิ์และผลรางวัลยังใช้ระบบเดิมในเบราว์เซอร์
