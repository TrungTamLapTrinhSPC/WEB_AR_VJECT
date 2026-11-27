#!/usr/bin/env python3
"""Generate AWS setup guide DOCX — Vietnamese and Japanese separately."""
from datetime import date
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

DOCS = Path(__file__).resolve().parent
TODAY = date.today().isoformat()
OUT_VI = DOCS / f"PA3_AWS_Setup_Guide_VI_{TODAY}.docx"
OUT_JA = DOCS / f"PA3_AWS_Setup_Guide_JA_{TODAY}.docx"


def set_run_font(run, name="Calibri", size=11, bold=False, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Yu Gothic")
    run.font.size = Pt(size)
    run.bold = bold
    if color:
        run.font.color.rgb = color


def add_heading(doc, text, level=1):
    p = doc.add_heading(text, level=level)
    for run in p.runs:
        set_run_font(run, size=16 if level == 1 else 13 if level == 2 else 12, bold=True)
    return p


def add_para(doc, text, *, bold=False, size=11, space_after=6):
    p = doc.add_paragraph()
    run = p.add_run(text)
    set_run_font(run, size=size, bold=bold)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.space_before = Pt(0)
    return p


def add_bullets(doc, items, numbered=False):
    style = "List Number" if numbered else "List Bullet"
    for item in items:
        p = doc.add_paragraph(style=style)
        run = p.add_run(item)
        set_run_font(run, size=11)
        p.paragraph_format.space_after = Pt(2)


def add_table(doc, headers, rows):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    for i, h in enumerate(headers):
        table.rows[0].cells[i].text = ""
        run = table.rows[0].cells[i].paragraphs[0].add_run(h)
        set_run_font(run, size=10, bold=True)
    for r_i, row in enumerate(rows):
        for c_i, val in enumerate(row):
            table.rows[r_i + 1].cells[c_i].text = ""
            run = table.rows[r_i + 1].cells[c_i].paragraphs[0].add_run(str(val))
            set_run_font(run, size=10)
    doc.add_paragraph()


def new_doc():
    doc = Document()
    for section in doc.sections:
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(2)
        section.right_margin = Cm(2)
    return doc


def add_cover(doc, title, subtitle, meta):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(title)
    set_run_font(r, size=18, bold=True, color=RGBColor(0x1E, 0x3A, 0x5F))
    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(sub.add_run(subtitle), size=12, color=RGBColor(0x4B, 0x55, 0x63))
    m = doc.add_paragraph()
    m.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(m.add_run(meta), size=9, color=RGBColor(0x6B, 0x72, 0x80))
    doc.add_paragraph()


def section_vi(doc):
    add_heading(doc, "Hướng dẫn tạo tài khoản AWS và khởi tạo dịch vụ", 1)
    add_para(doc, "Dự án: PA3 Hybrid AR (Admin Panel + Backend API + BIM/QR).", bold=True)
    add_para(
        doc,
        f"Ngày soạn: {date.today().strftime('%d/%m/%Y')}  |  Region đề xuất: Asia Pacific (Singapore) — ap-southeast-1",
    )
    add_para(
        doc,
        "Tài liệu hướng dẫn từng bước: đăng ký tài khoản AWS, liên kết thẻ thanh toán, "
        "rồi khởi tạo S3, RDS MySQL (2 GB RAM) và EC2 (4 GB RAM) theo cấu hình đã chốt.",
    )

    add_heading(doc, "0. Chuẩn bị trước khi bắt đầu", 2)
    add_bullets(
        doc,
        [
            "Email công ty (không dùng email cá nhân dùng chung nếu có thể).",
            "Số điện thoại nhận SMS / app xác thực MFA.",
            "Thẻ tín dụng hoặc thẻ ghi nợ quốc tế (Visa/Mastercard) có thể thanh toán USD.",
            "Địa chỉ thanh toán / mã số thuế (nếu AWS yêu cầu theo quốc gia).",
            "Quyết định tên tài nguyên: ví dụ bucket `ar-vject-prod`, DB `vjectar`, key pair `pa3-ec2`.",
        ],
    )
    add_table(
        doc,
        ["Dịch vụ", "Cấu hình chốt", "Mục đích"],
        [
            ["Region", "ap-southeast-1 (Singapore)", "Gần VN/JP, khớp hệ thống hiện tại"],
            ["EC2", "t3.medium · 2 vCPU · 4 GiB RAM · EBS 40–50 GB", "API Node + Nginx + Redis + PM2"],
            ["RDS MySQL", "db.t3.small · 2 vCPU · 2 GiB RAM · 20–30 GB", "Database vjectar"],
            ["S3", "1 bucket Standard · Block Public Access ON", "BIM / preview / QR / cover"],
        ],
    )

    add_heading(doc, "1. Tạo tài khoản AWS", 2)
    add_bullets(
        doc,
        [
            "Mở https://aws.amazon.com/ → Create an AWS Account (hoặc https://portal.aws.amazon.com/billing/signup).",
            "Nhập email root, mật khẩu mạnh, tên tài khoản (Account name) ví dụ `PA3-VJECT`.",
            "Chọn Account type: Business (nên dùng cho công ty) hoặc Personal.",
            "Điền thông tin liên hệ, địa chỉ công ty.",
            "Xác minh số điện thoại (SMS hoặc cuộc gọi).",
            "Chọn Support plan: Basic (miễn phí) là đủ lúc đầu.",
            "Đăng nhập Console: https://console.aws.amazon.com/",
        ],
        numbered=True,
    )
    add_para(
        doc,
        "Lưu ý bảo mật ngay sau khi tạo xong: bật MFA cho tài khoản root "
        "(IAM → Dashboard → Security recommendations → Add MFA). "
        "Không dùng tài khoản root để thao tác hàng ngày — tạo IAM user admin riêng (mục 3).",
        bold=True,
    )

    add_heading(doc, "2. Liên kết thẻ thanh toán", 2)
    add_bullets(
        doc,
        [
            "Vào Billing and Cost Management → Payment methods (hoặc Account → Payment method).",
            "Add a credit or debit card → nhập số thẻ, hạn, CVV, địa chỉ khớp thẻ.",
            "AWS có thể tạm giữ (authorization hold) vài USD để xác minh thẻ; thường hoàn sau vài ngày.",
            "Kiểm tra email / app ngân hàng nếu bị từ chối: bật giao dịch quốc tế / e-commerce.",
            "Đặt Currency nếu có tùy chọn; hóa đơn thường bằng USD.",
            "Tạo Budget cảnh báo sớm: Billing → Budgets → Create budget → Cost budget, "
            "ví dụ ngưỡng $100 / $150 / tháng, gửi email khi vượt 80% và 100%.",
        ],
        numbered=True,
    )
    add_para(
        doc,
        "Không chia sẻ thẻ root qua chat/email. Chỉ người phụ trách tài chính và admin AWS được chỉnh Payment methods.",
    )

    add_heading(doc, "3. Cấu hình bảo mật cơ bản (nên làm trước khi tạo EC2/RDS)", 2)
    add_heading(doc, "3.1. MFA cho root", 3)
    add_bullets(
        doc,
        [
            "Đăng nhập bằng root → IAM → Dashboard → Activate MFA on your root account.",
            "Chọn Virtual MFA device (Google Authenticator / Microsoft Authenticator / Authy).",
            "Quét QR, nhập 2 mã liên tiếp → Enable.",
        ],
        numbered=True,
    )
    add_heading(doc, "3.2. Tạo IAM user admin (dùng hàng ngày)", 3)
    add_bullets(
        doc,
        [
            "IAM → Users → Create user → ví dụ `pa3-admin`.",
            "Provide user access to the AWS Management Console → custom password.",
            "Attach policies trực tiếp: `AdministratorAccess` (giai đoạn đầu) "
            "hoặc nhóm quyền hẹp hơn khi đã quen.",
            "Bật MFA cho user này tương tự root.",
            "Đăng xuất root; từ nay đăng nhập bằng IAM user "
            "(Console login URL dạng: https://YOUR_ACCOUNT_ID.signin.aws.amazon.com/console).",
        ],
        numbered=True,
    )
    add_heading(doc, "3.3. Chọn Region", 3)
    add_para(
        doc,
        "Góc trên phải Console → chọn Asia Pacific (Singapore) ap-southeast-1. "
        "Mọi thao tác EC2 / RDS / S3 dưới đây thực hiện trong region này.",
    )

    add_heading(doc, "4. Khởi tạo S3 Bucket", 2)
    add_bullets(
        doc,
        [
            "Console → S3 → Create bucket.",
            "Bucket name: duy nhất toàn cầu, ví dụ `ar-vject-prod` (chỉ chữ thường, số, dấu `-`).",
            "AWS Region: Asia Pacific (Singapore) ap-southeast-1.",
            "Object Ownership: ACLs disabled (khuyến nghị).",
            "Block Public Access settings: giữ ON tất cả (Block all public access).",
            "Bucket Versioning: Enable (khuyến nghị) hoặc Disable nếu muốn đơn giản.",
            "Default encryption: SSE-S3 (Amazon S3 managed keys).",
            "Create bucket.",
        ],
        numbered=True,
    )
    add_para(doc, "Gợi ý cấu trúc thư mục (prefix) khi upload từ app:", bold=True)
    add_bullets(
        doc,
        [
            "`models/{projectId}/{modelId}/` — IFC / GLB / USDZ / metadata",
            "`uploads/project-covers/` — ảnh bìa dự án",
            "`qr/` hoặc theo project — PNG QR marker",
        ],
    )
    add_para(doc, "CORS (khi cần trình duyệt gọi trực tiếp — hiện app hay upload qua backend):", bold=True)
    add_para(
        doc,
        "S3 → bucket → Permissions → CORS → Edit. Ví dụ cho phép domain admin:\n"
        '[{"AllowedHeaders":["*"],"AllowedMethods":["GET","PUT","HEAD"],'
        '"AllowedOrigins":["https://YOUR-ADMIN-DOMAIN"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]',
        size=10,
    )
    add_para(
        doc,
        "Quyền truy cập: tạo IAM user hoặc gắn IAM Role cho EC2 với policy tối thiểu "
        "s3:GetObject, s3:PutObject, s3:DeleteObject, s3:ListBucket trên bucket này. "
        "Lưu Access Key vào biến môi trường backend: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, "
        "AWS_REGION=ap-southeast-1, AWS_S3_BUCKET=<tên bucket>.",
    )

    add_heading(doc, "5. Khởi tạo RDS MySQL (2 GB RAM)", 2)
    add_heading(doc, "5.1. Security Group cho RDS", 3)
    add_bullets(
        doc,
        [
            "EC2 → Security Groups → Create security group.",
            "Name: `pa3-rds-sg` · VPC: default VPC (hoặc VPC riêng nếu đã tạo).",
            "Inbound rules: Type MySQL/Aurora · Port 3306 · Source = Security Group của EC2 "
            "(sau khi tạo EC2 sẽ gắn; tạm thời có thể để SG EC2 placeholder hoặc chỉ IP văn phòng — "
            "không mở 0.0.0.0/0 ra Internet).",
            "Outbound: mặc định All traffic.",
            "Create security group.",
        ],
        numbered=True,
    )
    add_heading(doc, "5.2. Tạo database", 3)
    add_bullets(
        doc,
        [
            "RDS → Databases → Create database.",
            "Creation method: Standard create.",
            "Engine: MySQL · Version: 8.0.x (bản ổn định mới).",
            "Templates: Free tier (nếu còn đủ điều kiện tài khoản mới) hoặc Production / Dev-Test. "
            "Với cấu hình chốt chọn Dev/Test cũng được.",
            "DB instance identifier: ví dụ `pa3-vjectar`.",
            "Credentials: Master username `admin` (hoặc `vjectar`) · mật khẩu mạnh → lưu password manager.",
            "Instance configuration: Burstable classes → db.t3.small (2 vCPU, 2 GiB RAM).",
            "Storage: gp3 · Allocated storage 20–30 GB · tắt hoặc bật autoscaling tùy nhu cầu (ceiling ~50–100 GB).",
            "Connectivity: VPC mặc định · Public access: No · VPC security group: chọn `pa3-rds-sg`.",
            "Availability Zone: No preference · Multi-AZ: không bật (tiết kiệm chi phí).",
            "Database authentication: Password authentication.",
            "Additional configuration: Initial database name `vjectar` · Backup retention 7 days · "
            "Encryption Enable · Maintenance window chọn giờ ít dùng.",
            "Create database → chờ Status = Available (5–15 phút).",
        ],
        numbered=True,
    )
    add_para(
        doc,
        "Sau khi Available: copy Endpoint (hostname) vào backend `DB_HOST`. "
        "Port 3306 · `DB_NAME=vjectar` · `DB_SSL=true` · dùng `certs/global-bundle.pem` của AWS. "
        "Chạy migration / restore dump từ môi trường hiện tại.",
        bold=True,
    )

    add_heading(doc, "6. Khởi tạo EC2 (4 GB RAM)", 2)
    add_heading(doc, "6.1. Key pair (SSH)", 3)
    add_bullets(
        doc,
        [
            "EC2 → Key pairs → Create key pair.",
            "Name: `pa3-ec2` · Type: RSA · Format: `.pem` (Linux/Mac) hoặc `.ppk` (PuTTY/Windows).",
            "Download file private key → lưu an toàn, không commit vào Git.",
        ],
        numbered=True,
    )
    add_heading(doc, "6.2. Security Group cho EC2", 3)
    add_bullets(
        doc,
        [
            "Create security group `pa3-ec2-sg`.",
            "Inbound: SSH (22) chỉ từ IP văn phòng/VPN (My IP); HTTP 80 từ 0.0.0.0/0; HTTPS 443 từ 0.0.0.0/0.",
            "Không mở port 3001 ra Internet nếu đã dùng Nginx reverse proxy.",
            "Sau khi có `pa3-ec2-sg`, sửa `pa3-rds-sg` inbound 3306 Source = `pa3-ec2-sg`.",
        ],
        numbered=True,
    )
    add_heading(doc, "6.3. Launch instance", 3)
    add_bullets(
        doc,
        [
            "EC2 → Instances → Launch instances.",
            "Name: `pa3-api`.",
            "AMI: Amazon Linux 2023 hoặc Ubuntu Server 22.04 LTS.",
            "Instance type: t3.medium (2 vCPU, 4 GiB).",
            "Key pair: chọn `pa3-ec2`.",
            "Network: default VPC · Auto-assign public IP: Enable "
            "(hoặc gắn Elastic IP sau).",
            "Security group: `pa3-ec2-sg`.",
            "Storage: 1x gp3 · 40–50 GiB · (không cần encrypt nếu chưa yêu cầu, khuyến nghị encrypt).",
            "Launch instance → chờ Instance state = Running · Status check 2/2.",
        ],
        numbered=True,
    )
    add_heading(doc, "6.4. Elastic IP (IP cố định)", 3)
    add_bullets(
        doc,
        [
            "EC2 → Elastic IPs → Allocate Elastic IP address → Allocate.",
            "Actions → Associate Elastic IP address → chọn instance `pa3-api`.",
            "Dùng IP này cho DNS / firewall công ty. (Lưu ý: IP public không gắn instance vẫn bị tính phí).",
        ],
        numbered=True,
    )
    add_heading(doc, "6.5. Cài phần mềm trên EC2 (tóm tắt)", 3)
    add_bullets(
        doc,
        [
            "SSH: `ssh -i pa3-ec2.pem ec2-user@<ELASTIC_IP>` (Amazon Linux) hoặc `ubuntu@...` (Ubuntu).",
            "Cài: Node.js 20, Nginx, Redis, Git, PM2 (`npm i -g pm2`).",
            "Clone/deploy backend vào `/home/.../ar` · cấu hình `.env` (DB_HOST RDS, AWS_S3_*, Redis localhost).",
            "Build admin panel · copy `dist` vào thư mục Nginx (ví dụ `/var/www/ar`).",
            "Nginx: reverse proxy `/api_vjectar/` → `http://127.0.0.1:3001` · TLS Let's Encrypt (certbot).",
            "`pm2 start` process `ar` · `pm2 save` · `pm2 startup`.",
        ],
        numbered=True,
    )

    add_heading(doc, "7. Kết nối các dịch vụ với nhau", 2)
    add_table(
        doc,
        ["Từ → Đến", "Cách nối", "Biến / cấu hình"],
        [
            ["EC2 → RDS", "SG RDS chỉ nhận 3306 từ SG EC2 · cùng VPC", "DB_HOST=<rds-endpoint>"],
            ["EC2 → S3", "IAM user/role + Access Key hoặc Instance Role", "AWS_S3_BUCKET, AWS_REGION"],
            ["Internet → EC2", "80/443 qua Nginx · Elastic IP", "DNS A record"],
            ["Admin / AR app → S3", "Qua API backend hoặc presigned URL", "Không public bucket"],
        ],
    )

    add_heading(doc, "8. Checklist nghiệm thu", 2)
    add_bullets(
        doc,
        [
            "Root có MFA; thao tác hàng ngày bằng IAM user + MFA.",
            "Budget email đã bật.",
            "S3: upload/download thử file từ EC2 (AWS CLI hoặc API).",
            "RDS: kết nối MySQL từ EC2 thành công; không kết nối được từ máy ngoài Internet.",
            "EC2: HTTP/HTTPS mở được admin; API health OK; PM2 online.",
            "Upload BIM / tạo QR / đăng nhập admin hoạt động end-to-end.",
            "Ghi lại Endpoint RDS, Elastic IP, Bucket name, Account ID vào kho mật khẩu nội bộ.",
        ],
    )

    add_heading(doc, "9. Lỗi thường gặp", 2)
    add_table(
        doc,
        ["Hiện tượng", "Nguyên nhân thường gặp", "Cách xử lý"],
        [
            ["Không tạo được account / thẻ bị từ chối", "Ngân hàng chặn giao dịch quốc tế", "Bật online payment; thử thẻ khác; liên hệ ngân hàng"],
            ["EC2 không SSH được", "SG 22 không đúng IP / sai key", "Cập nhật My IP; kiểm tra .pem quyền 400"],
            ["App không nối RDS", "Public access No + SG chưa cho EC2", "Inbound 3306 Source = pa3-ec2-sg"],
            ["S3 upload 403", "IAM thiếu quyền / sai bucket/region", "Kiểm tra policy và AWS_REGION"],
            ["Chi phí tăng bất ngờ", "Elastic IP chưa gắn / snapshot / NAT", "Budgets + Cost Explorer hàng tuần"],
        ],
    )

    add_heading(doc, "10. Tham chiếu nhanh", 2)
    add_bullets(
        doc,
        [
            "Đăng ký: https://portal.aws.amazon.com/billing/signup",
            "Console: https://console.aws.amazon.com/",
            "Pricing Calculator: https://calculator.aws/",
            "RDS CA bundle: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html",
            "Cấu hình chi phí chi tiết: xem tài liệu PA3_AWS_Infrastructure_Proposal_VI_*.docx",
        ],
    )
    add_para(
        doc,
        "Tài liệu mang tính hướng dẫn thao tác. Giao diện AWS Console có thể đổi theo thời gian; "
        "nếu tên menu khác nhẹ, dùng ô Search trên Console (gõ S3, RDS, EC2, IAM, Billing).",
        bold=True,
    )


def section_ja(doc):
    add_heading(doc, "AWSアカウント作成とサービス初期構築ガイド", 1)
    add_para(doc, "対象: PA3 Hybrid AR（管理画面 + Backend API + BIM/QR）", bold=True)
    add_para(
        doc,
        f"作成日: {date.today().strftime('%Y/%m/%d')}  |  推奨リージョン: Asia Pacific (Singapore) — ap-southeast-1",
    )
    add_para(
        doc,
        "本資料は、AWSアカウント作成、支払いカード登録、"
        "S3 / RDS MySQL（2 GB RAM）/ EC2（4 GB RAM）の初期構築手順を説明する。",
    )

    add_heading(doc, "0. 事前準備", 2)
    add_bullets(
        doc,
        [
            "会社用メール（可能なら共有個人メールは避ける）。",
            "SMSまたは認証アプリを受け取れる電話番号。",
            "国際決済可能なクレジットカード／デビットカード（Visa/Mastercard）。",
            "請求先住所・税務情報（国により必要）。",
            "リソース名の方針例: バケット `ar-vject-prod`、DB `vjectar`、キーペア `pa3-ec2`。",
        ],
    )
    add_table(
        doc,
        ["サービス", "確定スペック", "用途"],
        [
            ["Region", "ap-southeast-1 (Singapore)", "現行システムと一致"],
            ["EC2", "t3.medium · 2 vCPU · 4 GiB · EBS 40–50 GB", "Node API + Nginx + Redis + PM2"],
            ["RDS MySQL", "db.t3.small · 2 vCPU · 2 GiB · 20–30 GB", "DB vjectar"],
            ["S3", "Standard 1バケット · 公開ブロックON", "BIM / preview / QR / cover"],
        ],
    )

    add_heading(doc, "1. AWSアカウント作成", 2)
    add_bullets(
        doc,
        [
            "https://aws.amazon.com/ で Create an AWS Account を開く。",
            "ルート用メール、強いパスワード、Account name（例: PA3-VJECT）を入力。",
            "Account type: Business（法人推奨）または Personal。",
            "連絡先・住所を入力し、電話番号認証（SMS/通話）を完了。",
            "Support plan: 初期は Basic（無料）で可。",
            "Console にログイン: https://console.aws.amazon.com/",
        ],
        numbered=True,
    )
    add_para(
        doc,
        "作成直後の必須対応: ルートアカウントに MFA を有効化する。"
        "日常作業ではルートを使わず、後述の IAM 管理者ユーザーを使用する。",
        bold=True,
    )

    add_heading(doc, "2. 支払いカードの登録", 2)
    add_bullets(
        doc,
        [
            "Billing and Cost Management → Payment methods を開く。",
            "Add a credit or debit card でカード情報・請求先を登録。",
            "本人確認のため数USDの仮売上（オーソリ）が発生する場合あり（数日で解除されることが多い）。",
            "拒否される場合は海外決済／EC利用を銀行側で有効化する。",
            "Budgets で月額上限アラートを設定（例: $100 / $150、80%と100%でメール通知）。",
        ],
        numbered=True,
    )

    add_heading(doc, "3. 基本セキュリティ", 2)
    add_heading(doc, "3.1. ルートMFA", 3)
    add_bullets(
        doc,
        [
            "ルートでログイン → IAM → Activate MFA on your root account。",
            "Virtual MFA（Authenticatorアプリ）でQRを登録し有効化。",
        ],
        numbered=True,
    )
    add_heading(doc, "3.2. 日常用IAMユーザー", 3)
    add_bullets(
        doc,
        [
            "IAM → Users → Create user（例: `pa3-admin`）。",
            "Console アクセスを有効化し、初期は `AdministratorAccess` を付与（慣れたら権限縮小）。",
            "このユーザーにも MFA を設定し、以降は IAM で操作する。",
        ],
        numbered=True,
    )
    add_heading(doc, "3.3. リージョン選択", 3)
    add_para(
        doc,
        "コンソール右上で Asia Pacific (Singapore) ap-southeast-1 を選択する。"
        "以降の S3 / RDS / EC2 はすべてこのリージョンで作成する。",
    )

    add_heading(doc, "4. S3バケット作成", 2)
    add_bullets(
        doc,
        [
            "S3 → Create bucket。",
            "Bucket name: 世界で一意（例: `ar-vject-prod`）。",
            "Region: ap-southeast-1。",
            "Block all public access: ON のまま。",
            "Default encryption: SSE-S3。",
            "Create bucket。",
        ],
        numbered=True,
    )
    add_para(doc, "推奨プレフィックス:", bold=True)
    add_bullets(
        doc,
        [
            "`models/{projectId}/{modelId}/`",
            "`uploads/project-covers/`",
            "`qr/`",
        ],
    )
    add_para(
        doc,
        "EC2またはAPI用に IAM で最小権限（Get/Put/Delete/List）を付与し、"
        "環境変数 AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_REGION / AWS_S3_BUCKET を設定する。",
    )

    add_heading(doc, "5. RDS MySQL 作成（2 GB RAM）", 2)
    add_heading(doc, "5.1. RDS用セキュリティグループ", 3)
    add_bullets(
        doc,
        [
            "Security group `pa3-rds-sg` を作成。",
            "Inbound: MySQL/Aurora 3306 · Source は後述の EC2 SG（インターネット全体 0.0.0.0/0 は禁止）。",
        ],
        numbered=True,
    )
    add_heading(doc, "5.2. DB作成", 3)
    add_bullets(
        doc,
        [
            "RDS → Create database → Standard create。",
            "Engine: MySQL 8.0.x。",
            "Identifier: `pa3-vjectar` · Master user/password を安全に保管。",
            "Instance: db.t3.small（2 GiB RAM）。",
            "Storage: gp3 20–30 GB · Public access: No · SG: `pa3-rds-sg`。",
            "Multi-AZ: 無効（コスト優先）· Initial DB name: `vjectar` · Backup 7 days。",
            "Create → Status が Available になるまで待機。",
        ],
        numbered=True,
    )
    add_para(
        doc,
        "Endpoint を `DB_HOST` に設定。`DB_SSL=true` と AWS の CA bundle を使用し、"
        "既存DBを migrate / restore する。",
        bold=True,
    )

    add_heading(doc, "6. EC2作成（4 GB RAM）", 2)
    add_bullets(
        doc,
        [
            "Key pair `pa3-ec2` を作成し秘密鍵を安全に保管。",
            "SG `pa3-ec2-sg`: SSH(22)は社内IPのみ、HTTP/HTTPSは必要に応じて開放。",
            "`pa3-rds-sg` の 3306 Source を `pa3-ec2-sg` に更新。",
            "Launch: AMI Amazon Linux 2023 または Ubuntu 22.04 · Type t3.medium · ストレージ 40–50 GB。",
            "Elastic IP を割り当ててインスタンスに関連付け（固定IP）。",
            "SSH後に Node 20 / Nginx / Redis / PM2 を導入し、backend と admin dist をデプロイ。",
        ],
        numbered=True,
    )

    add_heading(doc, "7. サービス間の接続", 2)
    add_table(
        doc,
        ["経路", "接続方法", "設定"],
        [
            ["EC2 → RDS", "同一VPC · SGで3306許可", "DB_HOST=<RDS Endpoint>"],
            ["EC2 → S3", "IAMキーまたはインスタンスロール", "AWS_S3_BUCKET / AWS_REGION"],
            ["Internet → EC2", "80/443 + Elastic IP", "DNS Aレコード"],
            ["App → S3", "API経由または署名付きURL", "バケットは非公開"],
        ],
    )

    add_heading(doc, "8. 受入チェックリスト", 2)
    add_bullets(
        doc,
        [
            "ルートMFA有効、日常はIAM+MFA。",
            "Budgetsメール設定済み。",
            "EC2からS3の読み書き成功。",
            "EC2からRDS接続成功、インターネットからは接続不可。",
            "HTTPSで管理画面・APIが動作、PM2 online。",
            "BIMアップロード / QR / ログインのE2E確認。",
        ],
    )

    add_heading(doc, "9. よくある問題", 2)
    add_table(
        doc,
        ["症状", "よくある原因", "対処"],
        [
            ["カード登録失敗", "海外決済制限", "銀行で有効化、別カードを試す"],
            ["SSH不可", "SGの22/鍵不一致", "My IP更新、鍵権限確認"],
            ["RDS接続不可", "SG未許可", "3306のSourceをEC2 SGに"],
            ["S3 403", "IAM権限不足", "ポリシーとリージョンを確認"],
            ["想定外の請求", "未関連付けEIP等", "Cost Explorerで週次確認"],
        ],
    )

    add_heading(doc, "10. 参考リンク", 2)
    add_bullets(
        doc,
        [
            "サインアップ: https://portal.aws.amazon.com/billing/signup",
            "コンソール: https://console.aws.amazon.com/",
            "料金見積: https://calculator.aws/",
            "費用提案書: PA3_AWS_Infrastructure_Proposal_JA_*.docx",
        ],
    )
    add_para(
        doc,
        "本資料は操作ガイドです。コンソールUIは変更される場合があります。"
        "メニュー名が異なる場合は上部Searchで S3 / RDS / EC2 / IAM / Billing を検索してください。",
        bold=True,
    )


def build_vi():
    doc = new_doc()
    add_cover(
        doc,
        "PA3 Hybrid AR\nHướng dẫn tạo tài khoản AWS & khởi tạo dịch vụ",
        "Tạo account · Liên kết thẻ · S3 · RDS · EC2",
        f"Region: ap-southeast-1  ·  {TODAY}\nEC2 4GB (t3.medium) · RDS 2GB (db.t3.small)",
    )
    section_vi(doc)
    doc.save(OUT_VI)
    print(f"Wrote {OUT_VI}")


def build_ja():
    doc = new_doc()
    add_cover(
        doc,
        "PA3 Hybrid AR\nAWSアカウント作成・サービス初期構築ガイド",
        "アカウント作成 · カード登録 · S3 · RDS · EC2",
        f"Region: ap-southeast-1  ·  {TODAY}\nEC2 4GB (t3.medium) · RDS 2GB (db.t3.small)",
    )
    section_ja(doc)
    doc.save(OUT_JA)
    print(f"Wrote {OUT_JA}")


if __name__ == "__main__":
    build_vi()
    build_ja()
