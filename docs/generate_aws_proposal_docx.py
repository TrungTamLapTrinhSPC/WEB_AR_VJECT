#!/usr/bin/env python3
"""Generate AWS architecture proposal DOCX — separate Vietnamese and Japanese files."""
from datetime import date
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

DOCS = Path(__file__).resolve().parent
TODAY = date.today().isoformat()
OUT_VI = DOCS / f"PA3_AWS_Infrastructure_Proposal_VI_{TODAY}.docx"
OUT_JA = DOCS / f"PA3_AWS_Infrastructure_Proposal_JA_{TODAY}.docx"


def set_run_font(run, name="Calibri", size=11, bold=False, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Yu Gothic" if name == "Calibri" else name)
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


def add_bullets(doc, items):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        run = p.add_run(item)
        set_run_font(run, size=11)
        p.paragraph_format.space_after = Pt(2)


def add_table(doc, headers, rows):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    hdr = table.rows[0].cells
    for i, h in enumerate(headers):
        hdr[i].text = ""
        run = hdr[i].paragraphs[0].add_run(h)
        set_run_font(run, size=10, bold=True)
    for r_i, row in enumerate(rows):
        cells = table.rows[r_i + 1].cells
        for c_i, val in enumerate(row):
            cells[c_i].text = ""
            run = cells[c_i].paragraphs[0].add_run(str(val))
            set_run_font(run, size=10)
    doc.add_paragraph()
    return table


def section_vi(doc):
    add_heading(doc, "ĐỀ XUẤT HẠ TẦNG AWS", 1)
    add_para(
        doc,
        "Dự án: PA3 Hybrid AR (Admin Panel + Backend API + BIM/QR/GPS).",
        bold=True,
    )
    add_para(
        doc,
        f"Ngày soạn: {date.today().strftime('%d/%m/%Y')}  |  Vùng đề xuất: Asia Pacific (Singapore) — ap-southeast-1 "
        "(khớp cấu hình hiện tại của hệ thống: AWS_REGION=ap-southeast-1).",
    )
    add_para(
        doc,
        "Mục tiêu: tạo tài khoản AWS mới và triển khai 3 dịch vụ cốt lõi — EC2, S3, RDS MySQL — "
        "đủ chạy production nhẹ/vừa, có đường nâng cấp khi tải BIM tăng.",
    )

    add_heading(doc, "1. Kiến trúc tổng quan", 2)
    add_bullets(
        doc,
        [
            "EC2: chạy Nginx (reverse proxy) + Node.js API (PM2) + Redis (cache) + công cụ chuyển đổi IFC (nếu bật trên server).",
            "RDS MySQL: cơ sở dữ liệu quản trị (users, projects, BIM metadata, QR, feedback…), SSL bắt buộc.",
            "S3: lưu file IFC/GLB/USDZ, ảnh preview BIM, ảnh bìa dự án, PNG QR.",
            "Client: Admin Panel (static) phục vụ qua Nginx trên EC2; ứng dụng AR mobile gọi API + tải model từ S3.",
        ],
    )
    add_para(
        doc,
        "Ghi chú: Redis đề xuất cài trên cùng EC2 ở giai đoạn đầu để tiết kiệm ElastiCache. "
        "Khi cần tách riêng có thể chuyển sang Amazon ElastiCache (chi phí thêm).",
    )

    add_heading(doc, "2. Cấu hình đề xuất (đã chốt)", 2)
    add_para(
        doc,
        "Theo yêu cầu ngân sách / vận hành: EC2 4 GB RAM, RDS 2 GB RAM.",
        bold=True,
    )
    add_table(
        doc,
        ["Thành phần", "Cấu hình đề xuất", "Lý do"],
        [
            [
                "EC2",
                "t3.medium (2 vCPU, 4 GiB RAM) · Amazon Linux 2023 / Ubuntu 22.04\n"
                "EBS gp3 40–50 GB · Elastic IP · Security Group: 22 (IP nội bộ), 80/443\n"
                "Nginx + TLS · PM2 process «ar» · Redis local · Swap 2 GB khuyến nghị",
                "Đủ API + Nginx + Redis trong 4 GB. IFC convert nặng nên chạy hàng đợi / "
                "ngoài giờ cao điểm; theo dõi RAM qua CloudWatch.",
            ],
            [
                "RDS MySQL",
                "MySQL 8.0 · db.t3.small (2 vCPU, 2 GiB RAM)\n"
                "Single-AZ · Storage gp3 20–30 GB · Backup 7 ngày · Public access: OFF\n"
                "SSL CA: global-bundle.pem · chỉ EC2 trong VPC được nối 3306",
                "Đủ metadata admin (users, projects, BIM, QR, feedback). "
                "Khi DB chậm / CPU credit thấp mới cân nhắc nâng lên db.t3.medium.",
            ],
            [
                "S3",
                "1 bucket (ví dụ ar-vject) · Region ap-southeast-1\n"
                "Block Public Access ON · IAM user/role riêng cho API · CORS giới hạn domain admin\n"
                "Prefix: models/{projectId}/{modelId}/ · uploads/ · qr/\n"
                "Lifecycle (tùy chọn): object ít dùng → Standard-IA sau 90 ngày",
                "Lưu BIM/preview/QR. Truy cập qua backend hoặc URL ký sẵn (presigned).",
            ],
        ],
    )

    add_heading(doc, "3. Bảo mật & vận hành tối thiểu", 2)
    add_bullets(
        doc,
        [
            "VPC riêng: EC2 + RDS cùng private subnet; RDS không public; SG RDS chỉ mở 3306 từ SG EC2.",
            "IAM: Access Key chỉ gắn quyền S3 tối thiểu (s3:PutObject/GetObject/DeleteObject trên bucket dự án).",
            "Secrets: JWT, DB password, SMTP, AWS key lưu trên server (.env) hoặc AWS Secrets Manager (giai đoạn sau).",
            "Backup: RDS automated backup + mysqldump định kỳ (cron đã có hint trong hệ thống).",
            "Giám sát: CloudWatch basic (CPU, disk, free storage RDS); cảnh báo billing > ngưỡng.",
            "HTTPS bắt buộc cho admin panel và API.",
        ],
    )

    add_heading(doc, "4. Ước tính chi phí duy trì hàng tháng (USD)", 2)
    add_para(
        doc,
        "Giá tham chiếu On-Demand, region Singapore (ap-southeast-1), cập nhật khoảng 10–11/2026. "
        "Chưa gồm thuế VAT/consumption tax. Giá AWS có thể thay đổi — nên đối chiếu AWS Pricing Calculator trước khi chốt.",
    )
    add_para(doc, "4.1. Chi phí cấu hình đề xuất (EC2 4 GB + RDS 2 GB)", bold=True)
    add_table(
        doc,
        ["Hạng mục", "Ước tính / tháng (USD)", "Ghi chú"],
        [
            ["EC2 t3.medium — 4 GiB RAM (730h)", "~38.5", "Linux On-Demand"],
            ["EBS gp3 50 GB", "~4–5", "Ổ hệ thống + log + temp IFC"],
            ["Elastic IP / Public IPv4", "~3.7", "Phí IPv4 công cộng ~$0.005/giờ"],
            ["RDS MySQL db.t3.small — 2 GiB RAM", "~38", "Instance compute; Single-AZ"],
            ["RDS storage gp3 20–30 GB", "~2–3", "Chưa tính IOPS phụ / Multi-AZ"],
            ["S3 Standard ~100–200 GB", "~2.5–5", "$0.025/GB-tháng; cộng request nhỏ"],
            ["Data transfer ra Internet", "~5–15", "Phụ thuộc tải model AR / ảnh"],
            ["Tổng (ước lượng)", "~95–110", "Thường ~100 USD/tháng nếu traffic thấp"],
        ],
    )

    add_para(doc, "4.2. Chi phí tùy chọn / nâng cấp sau này", bold=True)
    add_table(
        doc,
        ["Hạng mục", "Ước tính / tháng (USD)", "Khi nào cần"],
        [
            ["Nâng EC2 → t3.large (8 GiB)", "+~38.5", "IFC convert thường xuyên / RAM thiếu"],
            ["Nâng RDS → db.t3.medium (4 GiB)", "+~38", "DB chậm, nhiều query đồng thời"],
            ["RDS Multi-AZ (× ~2 compute)", "+~38", "Yêu cầu HA / failover tự động"],
            ["Application Load Balancer", "~20–25", "Nhiều EC2 / HTTPS qua ACM"],
            ["ElastiCache Redis (cache.t3.micro)", "~15–20", "Tách Redis khỏi EC2"],
            ["CloudFront CDN", "biến động", "Cache model/preview gần user Nhật/VN"],
            ["Reserved Instance 1 năm (EC2+RDS)", "giảm ~30–40%", "Khi đã ổn định >6 tháng"],
        ],
    )

    add_heading(doc, "5. Kế hoạch triển khai đề xuất (checklist)", 2)
    add_bullets(
        doc,
        [
            "Tạo AWS Account + bật MFA root + tạo IAM admin riêng.",
            "Tạo VPC (public subnet cho EC2, private cho RDS) + Security Groups.",
            "Tạo RDS MySQL → restore/migrate DB vjectar → bật SSL.",
            "Tạo S3 bucket + IAM policy tối thiểu → cấu hình CORS.",
            "Launch EC2 → cài Node 20, Nginx, Redis, PM2 → deploy backend + admin dist.",
            "Cập nhật .env: DB_HOST (RDS), AWS_S3_BUCKET, AWS_REGION=ap-southeast-1, Redis local.",
            "Trỏ DNS / firewall công ty tới Elastic IP; kiểm tra upload BIM + QR + feedback.",
            "Thiết lập CloudWatch alarm + ngân sách AWS Budgets (ví dụ cảnh báo > $150).",
        ],
    )

    add_heading(doc, "6. Kết luận đề xuất", 2)
    add_para(
        doc,
        "Cấu hình chốt: EC2 t3.medium (4 GiB RAM) + RDS MySQL db.t3.small (2 GiB RAM) + S3 Standard "
        "tại Singapore. Chi phí duy trì khoảng 95–110 USD/tháng (thường ~100 USD) tùy dung lượng BIM và băng thông AR. "
        "Khi IFC convert thường xuyên hoặc DB chậm, cân nhắc nâng EC2 lên 8 GiB và/hoặc RDS lên 4 GiB.",
    )
    add_para(
        doc,
        "Tài liệu này mang tính đề xuất kỹ thuật–tài chính. Giá cuối cùng phụ thuộc usage thực tế và bảng giá AWS tại thời điểm thanh toán.",
        bold=True,
    )


def section_ja(doc):
    add_heading(doc, "AWSインフラ提案書", 1)
    add_para(
        doc,
        "対象システム: PA3 Hybrid AR（管理画面 + Backend API + BIM/QR/GPS）",
        bold=True,
    )
    add_para(
        doc,
        f"作成日: {date.today().strftime('%Y/%m/%d')}  |  推奨リージョン: Asia Pacific (Singapore) — ap-southeast-1 "
        "（現行システムの AWS_REGION と一致）",
    )
    add_para(
        doc,
        "目的: 新規AWSアカウントを作成し、EC2 / S3 / RDS MySQL の3サービスを中心に、"
        "小〜中規模本番運用が可能な構成を提案する。BIM負荷増加時の拡張経路も明示する。",
    )

    add_heading(doc, "1. 全体アーキテクチャ", 2)
    add_bullets(
        doc,
        [
            "EC2: Nginx（リバースプロキシ）+ Node.js API（PM2）+ Redis（キャッシュ）+ IFC変換ツール（必要時）。",
            "RDS MySQL: ユーザー・プロジェクト・BIMメタデータ・QR・フィードバック等の管理DB。SSL必須。",
            "S3: IFC/GLB/USDZ、BIMプレビュー画像、プロジェクトカバー、QR PNG を保存。",
            "クライアント: 管理画面はEC2上のNginxで配信。モバイルARはAPI呼び出し＋S3からモデル取得。",
        ],
    )
    add_para(
        doc,
        "補足: 初期はコスト削減のため Redis をEC2同居とする。必要になった段階で Amazon ElastiCache へ分離可能。",
    )

    add_heading(doc, "2. 推奨構成（確定）", 2)
    add_para(
        doc,
        "予算・運用方針に基づき、EC2 は 4 GB RAM、RDS は 2 GB RAM とする。",
        bold=True,
    )
    add_table(
        doc,
        ["コンポーネント", "推奨スペック", "理由"],
        [
            [
                "EC2",
                "t3.medium（2 vCPU / 4 GiB RAM）· Amazon Linux 2023 または Ubuntu 22.04\n"
                "EBS gp3 40–50 GB · Elastic IP · SG: 22（社内IP）、80/443\n"
                "Nginx + TLS · PM2「ar」· ローカルRedis · Swap 2 GB 推奨",
                "API + Nginx + Redis を 4 GB で運用可能。"
                "重いIFC変換はキュー／オフピーク実行し、CloudWatchでRAMを監視。",
            ],
            [
                "RDS MySQL",
                "MySQL 8.0 · db.t3.small（2 vCPU / 2 GiB RAM）\n"
                "Single-AZ · gp3 20–30 GB · バックアップ7日 · Public access OFF\n"
                "SSL CA: global-bundle.pem · 3306は同一VPCのEC2のみ",
                "管理メタデータ（users / projects / BIM / QR / feedback）に十分。"
                "DBが遅い・CPUクレジット不足時のみ db.t3.medium へ検討。",
            ],
            [
                "S3",
                "バケット1つ（例: ar-vject）· ap-southeast-1\n"
                "Block Public Access ON · API専用IAM · CORSは管理画面ドメインに限定\n"
                "推奨プレフィックス: models/{projectId}/{modelId}/ · uploads/ · qr/\n"
                "Lifecycle（任意）: 90日後に低頻度アクセスへ移行",
                "BIM/preview/QR保管。アクセスはバックエンドまたは署名付きURL。",
            ],
        ],
    )

    add_heading(doc, "3. セキュリティと運用の最小要件", 2)
    add_bullets(
        doc,
        [
            "専用VPC: EC2は公開サブネット、RDSはプライベート。RDSの3306はEC2のSGからのみ許可。",
            "IAM: S3最小権限（対象バケットへの Put/Get/Delete のみ）のアクセスキーまたはロール。",
            "秘密情報: JWT・DB・SMTP・AWSキーはサーバの.env、または将来 Secrets Manager。",
            "バックアップ: RDS自動バックアップ + 定期 mysqldump。",
            "監視: CloudWatch（CPU、ディスク、RDS空き容量）と請求アラート。",
            "管理画面・APIはHTTPS必須。",
        ],
    )

    add_heading(doc, "4. 月額ランニングコスト試算（USD）", 2)
    add_para(
        doc,
        "参照価格: On-Demand / Singapore（ap-southeast-1）、おおむね2026年10–11月時点。"
        "税別。最終金額は実利用量とAWS公式価格表に依存するため、確定前に Pricing Calculator で再確認すること。",
    )
    add_para(doc, "4.1. 推奨構成の月額（EC2 4 GB + RDS 2 GB）", bold=True)
    add_table(
        doc,
        ["項目", "月額目安 (USD)", "備考"],
        [
            ["EC2 t3.medium — 4 GiB RAM（730h）", "~38.5", "Linux On-Demand"],
            ["EBS gp3 50 GB", "~4–5", "OS・ログ・IFC一時領域"],
            ["Elastic IP / 公開IPv4", "~3.7", "約 $0.005/時間"],
            ["RDS MySQL db.t3.small — 2 GiB RAM", "~38", "Single-AZ compute"],
            ["RDSストレージ gp3 20–30 GB", "~2–3", "IOPS追加・Multi-AZは別途"],
            ["S3 Standard 約100–200 GB", "~2.5–5", "$0.025/GB月 + リクエスト"],
            ["インターネット転送", "~5–15", "ARモデル配信量に依存"],
            ["合計（目安）", "~95–110", "低トラフィック時は約100 USD/月"],
        ],
    )

    add_para(doc, "4.2. 任意オプション／将来のスケールアップ", bold=True)
    add_table(
        doc,
        ["項目", "月額目安 (USD)", "導入タイミング"],
        [
            ["EC2を t3.large（8 GiB）へ", "+~38.5", "IFC変換が頻繁／メモリ不足時"],
            ["RDSを db.t3.medium（4 GiB）へ", "+~38", "DB遅延・同時クエリ増加時"],
            ["RDS Multi-AZ（compute約2倍）", "+~38", "自動フェイルオーバーが必要な場合"],
            ["Application Load Balancer", "~20–25", "複数EC2 / ACMによるHTTPS"],
            ["ElastiCache Redis（cache.t3.micro）", "~15–20", "RedisをEC2から分離する場合"],
            ["CloudFront CDN", "変動", "日越ユーザー向けにモデル配信を高速化"],
            ["1年 Reserved（EC2+RDS）", "約30–40%削減", "構成が半年以上安定した後"],
        ],
    )

    add_heading(doc, "5. 導入チェックリスト", 2)
    add_bullets(
        doc,
        [
            "AWSアカウント作成、ルートMFA有効化、IAM管理者ユーザー作成。",
            "VPC（EC2用public / RDS用private）とSecurity Groupを作成。",
            "RDS MySQL作成 → vjectar を移行 → SSL有効化。",
            "S3バケット作成 + 最小IAMポリシー + CORS設定。",
            "EC2起動 → Node 20 / Nginx / Redis / PM2 導入 → backendとadmin distをデプロイ。",
            ".env 更新: DB_HOST（RDS）、AWS_S3_BUCKET、AWS_REGION=ap-southeast-1、Redisローカル。",
            "DNS / 会社FWをElastic IPへ。BIMアップロード・QR・フィードバックを検証。",
            "CloudWatchアラームと AWS Budgets（例: $150超過で通知）を設定。",
        ],
    )

    add_heading(doc, "6. 結論", 2)
    add_para(
        doc,
        "確定構成: EC2 t3.medium（4 GiB RAM）+ RDS MySQL db.t3.small（2 GiB RAM）+ S3 Standard（Singapore）。"
        "月額ランニングコストの目安は 95–110 USD（おおむね約100 USD。BIM容量とAR転送量による）。"
        "IFC変換が頻繁、またはDBが遅い場合は、EC2 8 GiB および／または RDS 4 GiB へのスケールアップを検討する。",
    )
    add_para(
        doc,
        "本資料は技術・費用の提案です。最終請求額は実利用とAWS公式料金に従います。",
        bold=True,
    )


def new_doc():
    doc = Document()
    for section in doc.sections:
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(2)
        section.right_margin = Cm(2)
    return doc


def add_cover(doc, title, subtitle, meta_lines):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(title)
    set_run_font(r, size=18, bold=True, color=RGBColor(0x1E, 0x3A, 0x5F))

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r2 = sub.add_run(subtitle)
    set_run_font(r2, size=12, color=RGBColor(0x4B, 0x55, 0x63))

    meta = doc.add_paragraph()
    meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r3 = meta.add_run(meta_lines)
    set_run_font(r3, size=9, color=RGBColor(0x6B, 0x72, 0x80))
    doc.add_paragraph()


def build_vi():
    doc = new_doc()
    add_cover(
        doc,
        "PA3 Hybrid AR\nĐề xuất hạ tầng AWS",
        "EC2 · S3 · RDS MySQL",
        f"Vùng: ap-southeast-1 (Singapore)  ·  Ngày soạn: {TODAY}\n"
        "Giá: On-Demand USD/tháng (chưa thuế) — đối chiếu AWS Pricing Calculator trước khi chốt",
    )
    section_vi(doc)
    doc.save(OUT_VI)
    print(f"Wrote {OUT_VI}")


def build_ja():
    doc = new_doc()
    add_cover(
        doc,
        "PA3 Hybrid AR\nAWSインフラ提案書",
        "EC2 · S3 · RDS MySQL",
        f"リージョン: ap-southeast-1 (Singapore)  ·  作成日: {TODAY}\n"
        "料金: On-Demand USD/月（税別）— 確定前に AWS Pricing Calculator で再確認",
    )
    section_ja(doc)
    doc.save(OUT_JA)
    print(f"Wrote {OUT_JA}")


def build():
    build_vi()
    build_ja()


if __name__ == "__main__":
    build()
