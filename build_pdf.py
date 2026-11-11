import sys
import os
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#4A5568"))
        
        # Suppress running header on cover/page 1
        if self._pageNumber > 1:
            self.drawString(54, 11 * 72 - 36, "DSM-FIRMENICH | NIT WARANGAL CAMPUS RECRUITMENT DRIVE (FTE 2026-27)")
            self.setStrokeColor(colors.HexColor("#CBD5E0"))
            self.setLineWidth(0.5)
            self.line(54, 11 * 72 - 40, 8.5 * 72 - 54, 11 * 72 - 40)
            
        # Running footer
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(8.5 * 72 - 54, 36, page_text)
        self.drawString(54, 36, "CONFIDENTIAL & PROPRIETARY | ROLE: TECHNOLOGY TRAINEE (HYDERABAD)")
        self.setStrokeColor(colors.HexColor("#CBD5E0"))
        self.setLineWidth(0.5)
        self.line(54, 46, 8.5 * 72 - 54, 46)
        
        self.restoreState()

def build_pdf(filename="DSM_FIRMENICH_NITW_INTERVIEW_MASTER_GUIDE.pdf"):
    pdf_path = os.path.join("c:\\InClass", filename)
    doc = SimpleDocTemplate(
        pdf_path,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54
    )

    styles = getSampleStyleSheet()

    # Custom styles
    primary_color = colors.HexColor("#1A365D")   # Deep Navy
    secondary_color = colors.HexColor("#2B6CB0") # Slate Blue
    accent_color = colors.HexColor("#2C7A7B")    # Teal
    dark_neutral = colors.HexColor("#2D3748")    # Charcoal body
    card_bg = colors.HexColor("#F7FAFC")
    code_bg = colors.HexColor("#EDF2F7")
    border_color = colors.HexColor("#E2E8F0")

    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=primary_color,
        alignment=0,
        spaceAfter=6
    )

    subtitle_style = ParagraphStyle(
        'DocSubTitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=12,
        leading=16,
        textColor=secondary_color,
        spaceAfter=15
    )

    h1_style = ParagraphStyle(
        'H1',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=15,
        leading=19,
        textColor=primary_color,
        spaceBefore=14,
        spaceAfter=6,
        keepWithNext=True
    )

    h2_style = ParagraphStyle(
        'H2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11.5,
        leading=15,
        textColor=secondary_color,
        spaceBefore=10,
        spaceAfter=4,
        keepWithNext=True
    )

    h3_style = ParagraphStyle(
        'H3',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=10,
        leading=13,
        textColor=accent_color,
        spaceBefore=8,
        spaceAfter=3,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=13.5,
        textColor=dark_neutral,
        spaceAfter=6
    )

    bullet_style = ParagraphStyle(
        'BulletDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=dark_neutral,
        leftIndent=15,
        firstLineIndent=-10,
        spaceAfter=3
    )

    callout_style = ParagraphStyle(
        'CalloutText',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1A202C")
    )

    code_style = ParagraphStyle(
        'CodeText',
        parent=styles['Normal'],
        fontName='Courier',
        fontSize=8,
        leading=10.5,
        textColor=colors.HexColor("#1A202C")
    )

    table_header_style = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11,
        textColor=colors.white
    )

    table_cell_style = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8,
        leading=11,
        textColor=dark_neutral
    )

    table_cell_bold = ParagraphStyle(
        'TableCellBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=11,
        textColor=primary_color
    )

    story = []

    # ==========================
    # COVER / HEADER BANNER
    # ==========================
    story.append(Paragraph("DSM-FIRMENICH | NIT WARANGAL", title_style))
    story.append(Paragraph("<b>Technology Trainee Recruitment Drive (FTE 2026–27)</b> — CTC: ₹12–15 LPA<br/>Comprehensive Project Defense, Architecture Deep-Dive & Core CSE Master Guide", subtitle_style))
    story.append(HRFlowable(width="100%", thickness=2, color=primary_color, spaceBefore=0, spaceAfter=12))

    # Meta card table
    meta_data = [
        [Paragraph("<b>Target Role:</b> Technology Trainee", table_cell_style), Paragraph("<b>Location:</b> Hyderabad Global Tech Delivery Center", table_cell_style)],
        [Paragraph("<b>Eligible Branches:</b> CSE & MnC", table_cell_style), Paragraph("<b>Package:</b> ₹12.0 – ₹15.0 LPA", table_cell_style)],
        [Paragraph("<b>Target Batch:</b> 2026–2027 FTE", table_cell_style), Paragraph("<b>Interview Date:</b> 29 October 2026", table_cell_style)]
    ]
    meta_table = Table(meta_data, colWidths=[250, 254])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), card_bg),
        ('BOX', (0,0), (-1,-1), 1, border_color),
        ('INNERGRID', (0,0), (-1,-1), 0.5, border_color),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 10))

    # ==========================
    # SECTION 1: DRIVE TIMELINE & ELIMINATION STRATEGY
    # ==========================
    story.append(Paragraph("1. Drive Timeline & Elimination Strategy", h1_style))
    story.append(Paragraph("Campus recruitment at NIT Warangal follows a rigorous phased elimination funnel. Notice that <b>Group Discussion (GD) is the primary hurdle</b> where 50%–70% of candidates are eliminated before personal interviews.", body_style))

    sched_data = [
        [Paragraph("Time Slot", table_header_style), Paragraph("Activity", table_header_style), Paragraph("Strategic Objective & Survival Strategy", table_header_style)],
        [Paragraph("08:30 – 09:00 AM", table_cell_bold), Paragraph("Arrival & Networking", table_cell_style), Paragraph("Check in early, settle nerves, connect with batchmates and student coordinators.", table_cell_style)],
        [Paragraph("09:00 – 10:00 AM", table_cell_bold), Paragraph("Pre-Placement Talk (PPT)", table_cell_style), Paragraph("<b>HIGH LEVERAGE:</b> Take notes on keywords (sustainability, AI in formulation, Hyderabad tech center). Ask 1 thoughtful question to stand out to the panel.", table_cell_style)],
        [Paragraph("10:15 – 11:30 AM", table_cell_bold), Paragraph("Group Discussion (GD)", table_cell_style), Paragraph("<b>THE BIG FILTER:</b> Follow the 'Rule of 3 Entries'. Speak with structure, cite tech/ESG balance, and maintain collaborative leadership.", table_cell_style)],
        [Paragraph("11:30 – 12:00 PM", table_cell_bold), Paragraph("GD Shortlisting", table_cell_style), Paragraph("Shortlist announced. Prep printed CVs and project talking points immediately.", table_cell_style)],
        [Paragraph("12:00 – 12:30 PM", table_cell_bold), Paragraph("Behavioural Assessment", table_cell_style), Paragraph("Online psychometric/situational test. Prioritize ethics, team collaboration, and resilience.", table_cell_style)],
        [Paragraph("01:00 – 02:00 PM", table_cell_bold), Paragraph("Lunch Break", table_cell_style), Paragraph("Hydrate, review your 13-table schema, and rest your voice.", table_cell_style)],
        [Paragraph("02:00 – 06:30 PM", table_cell_bold), Paragraph("Personal Interviews", table_cell_style), Paragraph("<b>TECHNICAL & HR COMBINED:</b> Lead with your InClass project architecture, defend design trade-offs, and prove core CS foundations.", table_cell_style)]
    ]
    sched_table = Table(sched_data, colWidths=[95, 120, 289])
    sched_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary_color),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, card_bg]),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(sched_table)
    story.append(Spacer(1, 10))

    # GD Tactics Box
    gd_tips = [
        [Paragraph("<b>CRITICAL GD TACTIC: THE 'RULE OF 3 ENTRIES'</b><br/>"
                   "• <b>Entry 1 (First 2 mins):</b> Frame the problem multi-dimensionally: <i>'Let us evaluate this across three lenses: technological feasibility, business impact, and ESG/ethical sustainability.'</i><br/>"
                   "• <b>Entry 2 (Mid-way):</b> Bridge differing opinions with concrete tech insight: <i>'Adding to what my colleague mentioned on AI automation, upskilling and human-in-the-loop validation are essential for enterprise compliance.'</i><br/>"
                   "• <b>Entry 3 (Near End):</b> Synthesize consensus: <i>'To summarize our collective consensus, innovation is only sustainable when accompanied by responsible governance.'</i>", callout_style)]
    ]
    gd_box = Table(gd_tips, colWidths=[504])
    gd_box.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#EBF8FF")),
        ('BOX', (0,0), (-1,-1), 1, secondary_color),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(gd_box)
    story.append(Spacer(1, 12))

    # ==========================
    # SECTION 2: COMPANY BACKGROUND & HYDERABAD ROLE
    # ==========================
    story.append(Paragraph("2. DSM-Firmenich: Company Overview & Role Context", h1_style))
    story.append(Paragraph("<b>Who They Are:</b> Formed in May 2023 through the landmark merger of <b>DSM</b> (Dutch health, nutrition, and bioscience pioneer founded in 1902) and <b>Firmenich</b> (Swiss fragrance and taste leader founded in 1895). They operate across 4 distinct business pillars:", body_style))
    story.append(Paragraph("• <b>Perfumery & Beauty:</b> Fine fragrances, personal care, cosmetics, and aroma ingredients.", bullet_style))
    story.append(Paragraph("• <b>Taste, Texture & Health:</b> Food & beverage ingredients, alternative dietary proteins, natural sweeteners.", bullet_style))
    story.append(Paragraph("• <b>Health, Nutrition & Care:</b> Dietary supplements, early-life nutrition, medical nutrition, pharmaceuticals.", bullet_style))
    story.append(Paragraph("• <b>Animal Nutrition & Health:</b> Sustainable livestock feed solutions, emissions reduction technologies.", bullet_style))
    story.append(Paragraph("<b>The Hyderabad Technology Center:</b> DSM-Firmenich’s Hyderabad hub is their premier <b>Global Digital & Technology Delivery Center</b>. Fresh Technology Trainees work on modern cloud migrations (Azure/AWS), generative AI in sensory formulation, real-time IoT in biomanufacturing, and enterprise microservices. When asked <i>'Why dsm-firmenich?'</i>, emphasize your desire to apply software engineering to tangible bioscience and consumer sustainability rather than generic ad-tech.", body_style))
    story.append(Spacer(1, 10))

    # ==========================
    # SECTION 3: INCLASS PROJECT DEFENSE & ARCHITECTURE
    # ==========================
    story.append(Paragraph("3. InClass Project: Complete Technical Defense", h1_style))
    story.append(Paragraph("This is your flagship resume project. Interviewers will drill into its architecture, state management, security protocols, and machine learning components.", body_style))

    # Elevator pitch
    pitch_data = [
        [Paragraph("<b>THE 60-SECOND ELEVATOR PITCH</b><br/>"
                   "<i>'InClass is a production-grade, anti-proxy attendance platform deployed on AWS EC2. Traditional QR-code and password attendance systems suffer from rampant proxy attendance via WhatsApp code sharing. To eliminate this, I architected a multi-layered verification system combining an InsightFace AI microservice running in FastAPI, hardware-bound FIDO2/WebAuthn biometrics, GPS Geofencing calculated via the Haversine formula, and real-time Socket.io state synchronization to a faculty monitoring dashboard. The backend utilizes a 13-table PostgreSQL schema leveraging the pgvector extension for sub-millisecond 512-dimensional vector search.'</i>", callout_style)]
    ]
    pitch_box = Table(pitch_data, colWidths=[504])
    pitch_box.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#FEFCBF")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#D69E2E")),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
        ('RIGHTPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(pitch_box)
    story.append(Spacer(1, 10))

    story.append(Paragraph("Architecture Breakdown Across the 5 Core Layers", h2_style))

    arch_items = [
        [Paragraph("Layer", table_header_style), Paragraph("Technologies", table_header_style), Paragraph("Implementation Details & Design Rationale", table_header_style)],
        [Paragraph("Frontend Client", table_cell_bold), Paragraph("React 19, Vite, CSS Modules, SimpleWebAuthn, Socket.io Client", table_cell_style), Paragraph("Single Page Application (SPA). Captures camera frames via HTML5 Canvas, fetches GPS coords via Geolocation API, scopes styling with CSS Modules to prevent collisions, and manages FIDO2 credentials via SimpleWebAuthn browser client.", table_cell_style)],
        [Paragraph("API Gateway & Server", table_cell_bold), Paragraph("Node.js 22, Express.js 5.1, JWT, express-rate-limit, Winston", table_cell_style), Paragraph("Stateless REST API gateway. Implements multi-tiered rate limiters, verifies 24-hour HS256 JWT tokens, manages active Socket.io rooms (session_{id}), and handles fraud detection (unique constraint error 23505).", table_cell_style)],
        [Paragraph("AI Microservice", table_cell_bold), Paragraph("Python FastAPI, InsightFace (ArcFace), OpenCV, NumPy", table_cell_style), Paragraph("Decoupled microservice on port 8000. Extracts 512-dimensional embeddings using the buffalo_l model. Employs OpenCV Laplacian blur checks, grayscale brightness tests, and multi-face rejection before model execution.", table_cell_style)],
        [Paragraph("Relational & Vector DB", table_cell_bold), Paragraph("PostgreSQL 16, pgvector extension, IVFFlat index", table_cell_style), Paragraph("13 normalized tables. Users table stores embedding vector(512). IVFFlat index with 100 Voronoi lists enables fast cosine distance (<=>) queries. Composite unique constraint prevents duplicate attendance.", table_cell_style)],
        [Paragraph("Cloud & Infrastructure", table_cell_bold), Paragraph("AWS EC2, Nginx, PM2, GitHub Actions CI/CD, AWS S3", table_cell_style), Paragraph("Ubuntu EC2 instance. Nginx reverse proxies HTTPS to Node (5000) and FastAPI (8000). PM2 handles cluster mode and zero-downtime restarts. GitHub Actions automates linting, building, and SSH deployment.", table_cell_style)]
    ]
    arch_table = Table(arch_items, colWidths=[80, 110, 314])
    arch_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary_color),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, card_bg]),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(arch_table)
    story.append(Spacer(1, 10))

    # Deep Dive: Face Pipeline
    story.append(Paragraph("Deep Dive 1: InsightFace Pipeline & 4-Pose Enrollment", h2_style))
    story.append(Paragraph("<b>Why a separate Python microservice?</b> Node.js is single-threaded and event-loop driven. Running CPU-bound tensor operations in Node blocks all incoming HTTP requests. Python provides native C++ bindings for NumPy and ONNX Runtime.<br/>"
                           "<b>The Pre-Inference Quality Filters:</b><br/>"
                           "1. <b>Blur Detection:</b> Computes the variance of the Laplacian: Var(∇²I) = Var(∂²I/∂x² + ∂²I/∂y²). If score &lt; 50.0, the frame is rejected before triggering neural network inference, saving precious CPU cycles.<br/>"
                           "2. <b>Low-Light Check:</b> Grayscale mean pixel intensity must exceed 20.0 (μ &gt; 20).<br/>"
                           "3. <b>Bounding Box Proximity:</b> Area ratio (face_area / frame_area) must stay between 3% (too far) and 55% (too close) to prevent fisheye optical distortion.<br/>"
                           "4. <b>Multi-Face Rejection:</b> If face_count &gt; 1, inference aborts: <i>'Only one face allowed. Step out of frame.'</i><br/>"
                           "<b>4-Pose Enrollment:</b> Captures front, left, right, and tilted poses. Each 512-dim embedding is L2-normalized, averaged, and stored in PostgreSQL: <b>E_final = (1/4) Σ (E_i / ||E_i||)</b>.<br/>"
                           "<b>1:1 Verification:</b> Computes Cosine Similarity between live embedding and stored embedding: <b>cos(θ) = (A · B) / (||A|| ||B||)</b>. Threshold ≥ 0.35 similarity confirms identity.", body_style))
    story.append(Spacer(1, 8))

    # Deep Dive: WebAuthn
    story.append(Paragraph("Deep Dive 2: FIDO2 / WebAuthn Hardware Cryptography", h2_style))
    story.append(Paragraph("<b>How it works:</b> WebAuthn replaces vulnerable passwords with asymmetric public-key cryptography bound to the client's device hardware (TouchID, FaceID, Windows Hello, YubiKey).<br/>"
                           "• <b>Registration:</b> Backend issues a random cryptographic challenge and Relying Party ID (RP_ID). The device TPM/Secure Enclave generates a keypair: private key stays locked in hardware; public key and credential_id are stored in the `webauthn_credentials` table.<br/>"
                           "• <b>Authentication:</b> Backend issues a fresh challenge. Device prompts user biometrics, signs the challenge with the private key, increments an internal Signature Counter (`sign_count`), and returns the payload.<br/>"
                           "• <b>Replay Attack Prevention:</b> The backend validates that `sign_count &gt; previous_sign_count`. If cloned or replayed, authentication fails immediately.<br/>"
                           "• <b>Origin Binding:</b> Signatures are cryptographically bound to the browser's exact domain URL (`inclass.edu`). Phishing sites cannot relay the authentication.", body_style))
    story.append(Spacer(1, 8))

    # Deep Dive: Geofencing
    story.append(Paragraph("Deep Dive 3: GPS Geofencing via the Haversine Equation", h2_style))
    story.append(Paragraph("To verify that a student is physically inside the lecture hall rather than in their dorm room, InClass computes the great-circle surface distance between classroom coordinates (lat1, lon1) and student device GPS (lat2, lon2) over a sphere of Earth's mean radius R = 6,371 km:<br/>"
                           "• Δφ = lat2 - lat1, Δλ = lon2 - lon1 (in radians)<br/>"
                           "• a = sin²(Δφ / 2) + cos(φ1) · cos(φ2) · sin²(Δλ / 2)<br/>"
                           "• c = 2 · atan2(√a, √(1 - a))<br/>"
                           "• d = R · c<br/>"
                           "If distance <b>d ≤ 50 meters</b>, the geofence check passes. 50 meters accommodates typical mobile GPS indoor drift (5–15m margin of error) while strictly excluding adjacent campus blocks.", body_style))
    story.append(Spacer(1, 10))

    # ==========================
    # SECTION 4: THE NUMBERS & METRICS TABLE
    # ==========================
    story.append(Paragraph("4. The Numbers, Metrics & Engineering Constants", h1_style))
    story.append(Paragraph("Memorize these exact constants. Quoting specific parameters demonstrates that you personally authored and tuned the codebase.", body_style))

    num_data = [
        [Paragraph("Metric / Number", table_header_style), Paragraph("Value in Code", table_header_style), Paragraph("Architectural & Engineering Rationale", table_header_style)],
        [Paragraph("Face Embedding Size", table_cell_bold), Paragraph("512 dimensions", table_cell_style), Paragraph("Output dimension of InsightFace buffalo_l (ArcFace). Optimal latent space for distinguishing human facial features.", table_cell_style)],
        [Paragraph("Detection Resolution", table_cell_bold), Paragraph("640 × 640 px", table_cell_style), Paragraph("Input size for SCRFD detection. Balances landmark detection accuracy with low CPU latency.", table_cell_style)],
        [Paragraph("Blur Threshold", table_cell_bold), Paragraph("50.0 variance", table_cell_style), Paragraph("Variance of Laplacian Var(∇²I). Frames below 50 are motion-blurred and fail before model execution.", table_cell_style)],
        [Paragraph("Low-Light Threshold", table_cell_bold), Paragraph("20.0 intensity", table_cell_style), Paragraph("Grayscale pixel intensity mean μ ∈ [0, 255]. Rejects underexposed frames (&lt; 20).", table_cell_style)],
        [Paragraph("Face Area Range", table_cell_bold), Paragraph("3% to 55%", table_cell_style), Paragraph("Face area relative to frame. Below 3% is too distant; above 55% causes optical lens distortion.", table_cell_style)],
        [Paragraph("IVFFlat Voronoi Lists", table_cell_bold), Paragraph("lists = 100", table_cell_style), Paragraph("K-means clusters in pgvector. Optimal for 5K–50K campus students (lists ≈ √N).", table_cell_style)],
        [Paragraph("Unique Violation Error", table_cell_bold), Paragraph("23505", table_cell_style), Paragraph("PostgreSQL error code for UNIQUE(session_id, student_id). Prevents concurrent double-marking.", table_cell_style)],
        [Paragraph("Earth Mean Radius", table_cell_bold), Paragraph("6,371 km", table_cell_style), Paragraph("Volumetric radius of Earth used in spherical trigonometry in the Haversine equation.", table_cell_style)],
        [Paragraph("Geofence Radius", table_cell_bold), Paragraph("50 meters", table_cell_style), Paragraph("Tolerates standard smartphone indoor GPS hardware drift while isolating lecture halls.", table_cell_style)],
        [Paragraph("Global API Rate Limit", table_cell_bold), Paragraph("200 req / 15 min", table_cell_style), Paragraph("Restricts global IP request volume to defend against web scrapers and DoS bots.", table_cell_style)],
        [Paragraph("Auth Rate Limit", table_cell_bold), Paragraph("50 req / 15 min", table_cell_style), Paragraph("Guards /login and /register from automated credential stuffing and dictionary attacks.", table_cell_style)],
        [Paragraph("Attendance Rate Limit", table_cell_bold), Paragraph("30 req / 1 min", table_cell_style), Paragraph("Stops automated scripts from brute-forcing active session codes.", table_cell_style)],
        [Paragraph("JWT Lifetime", table_cell_bold), Paragraph("24 hours", table_cell_style), Paragraph("Allows students to attend classes throughout the day without repetitive re-logins.", table_cell_style)],
        [Paragraph("bcrypt Salt Rounds", table_cell_bold), Paragraph("10 rounds", table_cell_style), Paragraph("2¹⁰ = 1,024 iterations (~80ms). Fast enough for user login; prohibitive for GPU cracking.", table_cell_style)],
        [Paragraph("Port Allocation", table_cell_bold), Paragraph("443, 5000, 8000, 5432", table_cell_style), Paragraph("443 (Nginx SSL), 5000 (Node API Gateway), 8000 (FastAPI AI), 5432 (PostgreSQL DB).", table_cell_style)]
    ]
    num_table = Table(num_data, colWidths=[110, 85, 309])
    num_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary_color),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, card_bg]),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(num_table)
    story.append(Spacer(1, 10))

    # ==========================
    # SECTION 5: 13-TABLE DATABASE SCHEMA
    # ==========================
    story.append(Paragraph("5. The 13-Table Relational Schema (PostgreSQL)", h1_style))
    story.append(Paragraph("Be prepared to sketch table relationships on paper. Notice how user identity, courses, biometrics, and sessions are decoupled:", body_style))

    schema_data = [
        [Paragraph("Table Name", table_header_style), Paragraph("Primary Key & Key Foreign Keys", table_header_style), Paragraph("Core Purpose & Important Constraints", table_header_style)],
        [Paragraph("1. colleges", table_cell_bold), Paragraph("id (SERIAL PK)", table_cell_style), Paragraph("Directory of universities (seeded with NIT Warangal, etc.).", table_cell_style)],
        [Paragraph("2. departments", table_cell_bold), Paragraph("id (SERIAL PK)", table_cell_style), Paragraph("Academic branches (CSE, MnC, ECE, MECH, etc.).", table_cell_style)],
        [Paragraph("3. users", table_cell_bold), Paragraph("id (SERIAL PK), college_id, dept_id", table_cell_style), Paragraph("Multi-role users (student, faculty, admin). Stores bcrypt password and embedding vector(512).", table_cell_style)],
        [Paragraph("4. courses", table_cell_bold), Paragraph("id (SERIAL PK), faculty_id -> users(id)", table_cell_style), Paragraph("Course catalog with course codes, credits, and faculty ownership.", table_cell_style)],
        [Paragraph("5. sessions", table_cell_bold), Paragraph("id (SERIAL PK), course_id -> courses(id)", table_cell_style), Paragraph("Timed attendance windows. Stores session_code, code_expires_at, is_active flag.", table_cell_style)],
        [Paragraph("6. attendance", table_cell_bold), Paragraph("id (SERIAL PK), session_id, student_id", table_cell_style), Paragraph("Core attendance log. Enforces UNIQUE(session_id, student_id) to prevent duplicate records.", table_cell_style)],
        [Paragraph("7. registrations", table_cell_bold), Paragraph("id (SERIAL PK), student_id, course_id", table_cell_style), Paragraph("Student course enrollments (status: pending, approved, rejected). UNIQUE(student_id, course_id).", table_cell_style)],
        [Paragraph("8. otps", table_cell_bold), Paragraph("id (SERIAL PK), user_id -> users(id)", table_cell_style), Paragraph("Email/SMS verification hashes with expires_at timestamp. UNIQUE(user_id).", table_cell_style)],
        [Paragraph("9. biometric_face", table_cell_bold), Paragraph("id (SERIAL PK), user_id -> users(id)", table_cell_style), Paragraph("Encrypted backup of face embeddings using AES-256 at rest.", table_cell_style)],
        [Paragraph("10. webauthn_credentials", table_cell_bold), Paragraph("id (SERIAL PK), user_id -> users(id)", table_cell_style), Paragraph("FIDO2 public keys, credential_id (TEXT UNIQUE), and sign_count replay counter.", table_cell_style)],
        [Paragraph("11. expired_code_reports", table_cell_bold), Paragraph("id (SERIAL PK), student_id, session_id", table_cell_style), Paragraph("Audit workflow when student claims session code expired prematurely.", table_cell_style)],
        [Paragraph("12. duplicate_reports", table_cell_bold), Paragraph("id (SERIAL PK), session_id -> sessions", table_cell_style), Paragraph("Flagged audit trail when duplicate or anomalous submissions are attempted.", table_cell_style)],
        [Paragraph("13. medical_leaves", table_cell_bold), Paragraph("id (SERIAL PK), student_id -> users(id)", table_cell_style), Paragraph("Leave requests with certificate_url (AWS S3) and faculty review workflow.", table_cell_style)]
    ]
    schema_table = Table(schema_data, colWidths=[105, 145, 254])
    schema_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary_color),
        ('ALIGN', (0,0), (-1,-1), 'LEFT'),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, card_bg]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(schema_table)
    story.append(Spacer(1, 10))

    # ==========================
    # SECTION 6: HIGH-FREQUENCY INTERVIEW QUESTIONS
    # ==========================
    story.append(Paragraph("6. Project Interview Questions & Senior Answers", h1_style))

    qa_list = [
        ("Q1: 200 students submit attendance in the same 15 seconds. Will your server crash?",
         "The primary bottleneck is not Node.js I/O, but CPU-bound AI inference and database write locks. Node runs in PM2 Cluster Mode utilizing all CPU cores. PostgreSQL queries use pg.Pool with 25 pre-warmed connections to prevent connection starvation. For heavy bursts, we decouple synchronous face inference with an asynchronous queue (Redis/BullMQ): the client receives HTTP 202 Accepted, background workers execute InsightFace, and confirmation is pushed via Socket.io."),
        
        ("Q2: Why Socket.io over HTTP polling for the faculty dashboard?",
         "In a class of 100 students, polling every 2 seconds produces 3,000 HTTP requests per minute, each carrying ~1KB of HTTP headers and creating database thrashing. Socket.io uses a single persistent TCP connection with 2-byte frame overhead. Utilizing Socket.io Rooms (session_{sessionId}), the server pushes attendance:marked only when a real event occurs, delivering true zero-latency updates with minimal server load."),

        ("Q3: What is the difference between FAR and FRR, and why threshold 0.35?",
         "FAR (False Acceptance Rate / Type I Error) is verifying a proxy as genuine. FRR (False Rejection Rate / Type II Error) is rejecting a legitimate student. In attendance, FAR must approach zero. Using InsightFace's L2-normalized 512-dim embeddings, a similarity threshold of 0.35 achieves an FAR under 0.01% while keeping FRR under 1.5%. Our 4-pose enrollment tolerates minor camera tilt without false rejections."),

        ("Q4: IVFFlat vs HNSW in pgvector — why did you pick IVFFlat?",
         "Both are Approximate Nearest Neighbor (ANN) indexes. HNSW constructs a multi-layer graph providing high recall but demands enormous RAM and long build times. IVFFlat partitions vector space into Voronoi cells via k-means (lists=100). For an educational institution with 5,000–50,000 students, IVFFlat provides sub-millisecond search while fitting comfortably into standard PostgreSQL RAM allocations on an EC2 instance."),

        ("Q5: How do you prevent React camera memory leaks?",
         "Calling navigator.mediaDevices.getUserMedia() binds native camera hardware. We store the MediaStream in a useRef rather than React state to avoid re-render loops. In the useEffect return cleanup callback, we explicitly iterate over all tracks and invoke track.stop(). This immediately releases the hardware capture device when the user navigates away."),

        ("Q6: How would you revoke a compromised JWT before its 24-hour expiry?",
         "Because standard JWTs are stateless, the server cannot natively invalidate them. We implement a Redis Token Blacklist storing revoked jti (JWT ID) claims with a TTL equal to the token's remaining lifespan. Our auth middleware performs an O(1) in-memory check against Redis before verifying signature cryptography.")
    ]

    for q, a in qa_list:
        story.append(Paragraph(f"<b>{q}</b>", h2_style))
        story.append(Paragraph(a, body_style))
        story.append(Spacer(1, 3))

    story.append(Spacer(1, 8))

    # ==========================
    # SECTION 7: CORE CSE FUNDAMENTALS CHEAT SHEET
    # ==========================
    story.append(Paragraph("7. Core Computer Science Fundamentals", h1_style))
    story.append(Paragraph("Interviewers at NIT campus drives test these 5 foundational pillars to assess your theoretical depth:", body_style))

    # OOPs
    story.append(Paragraph("A. Object-Oriented Programming (OOPs)", h2_style))
    story.append(Paragraph("• <b>4 Pillars:</b> Encapsulation (data hiding via private fields/getters), Abstraction (hiding implementation details via interfaces), Inheritance (code reuse via base classes), Polymorphism (Overloading = static/compile-time; Overriding = dynamic/run-time).<br/>"
                           "• <b>Diamond Problem:</b> Ambiguity when Class D inherits from B and C, both inheriting from A. Resolved in Java via interfaces; in C++ via virtual base classes (`class B : virtual public A`); in Python via Method Resolution Order (C3 Linearization).<br/>"
                           "• <b>SOLID Principles:</b> Single Responsibility (1 reason to change), Open/Closed (open for extension, closed for modification), Liskov Substitution (subtypes must replace base types seamlessly), Interface Segregation (small specific interfaces), Dependency Inversion (depend on abstractions, not concretions).", body_style))

    # DBMS
    story.append(Paragraph("B. Database Management Systems (DBMS) & SQL", h2_style))
    story.append(Paragraph("• <b>ACID Properties:</b> Atomicity (all or nothing), Consistency (preserves invariants/constraints), Isolation (concurrent transactions execute without interference), Durability (committed data survives crashes via Write-Ahead Logs / WAL).<br/>"
                           "• <b>B+ Trees:</b> Balanced tree where records are stored strictly in leaf nodes linked as a doubly-linked list. Internal nodes contain only routing keys. Highly optimized for disk block reads and range queries (`BETWEEN`, `>`, `<`).<br/>"
                           "• <b>SQL: 2nd Highest Salary:</b><br/>"
                           "&nbsp;&nbsp;<code>SELECT DISTINCT salary FROM Employee ORDER BY salary DESC LIMIT 1 OFFSET 1;</code><br/>"
                           "&nbsp;&nbsp;Or via Window Function: <code>WITH R AS (SELECT salary, DENSE_RANK() OVER(ORDER BY salary DESC) as rk FROM Employee) SELECT salary FROM R WHERE rk = 2;</code><br/>"
                           "• <b>WHERE vs HAVING:</b> <code>WHERE</code> filters raw rows before aggregation; <code>HAVING</code> filters aggregated groups after <code>GROUP BY</code>.", body_style))

    # OS
    story.append(Paragraph("C. Operating Systems (OS)", h2_style))
    story.append(Paragraph("• <b>Process vs Thread:</b> Process is an independent program with isolated address space. Thread is a lightweight execution unit sharing code, data, heap, and open files with sibling threads, but retaining its own private Thread ID, Program Counter (PC), Registers, and Call Stack.<br/>"
                           "• <b>Coffman Deadlock Conditions:</b> Deadlock requires all 4 conditions simultaneously: (1) Mutual Exclusion, (2) Hold and Wait, (3) No Preemption, (4) Circular Wait. Breaking any one condition prevents deadlock.<br/>"
                           "• <b>Virtual Memory & Paging:</b> Paging maps virtual pages to physical memory frames. A <b>Page Fault</b> interrupt occurs when a requested page is not in RAM; the OS swaps it in from disk. <b>Thrashing</b> occurs when the system spends more time swapping pages than executing code.", body_style))

    # CN
    story.append(Paragraph("D. Computer Networks (CN)", h2_style))
    story.append(Paragraph("• <b>What happens when typing google.com:</b> (1) URL parsing, (2) DNS resolution (Browser Cache → OS → ISP Resolver → Root/TLD/Auth DNS), (3) TCP 3-way handshake (SYN, SYN-ACK, ACK), (4) TLS Handshake for HTTPS, (5) HTTP GET request and server response, (6) Browser DOM/CSSOM parsing and layout rendering.<br/>"
                           "• <b>TCP vs UDP:</b> TCP is connection-oriented, guaranteed, ordered, with congestion control (20-60B header); UDP is connectionless, unreliable, fire-and-forget, with low latency (8B header; ideal for VoIP/streaming).", body_style))

    # DSA
    story.append(Paragraph("E. Data Structures & Algorithms Patterns", h2_style))
    story.append(Paragraph("• <b>Two Pointers / Sliding Window:</b> Ideal for subarray/substring problems without nested O(N²) loops (e.g. longest substring without repeating characters).<br/>"
                           "• <b>HashMaps:</b> Trade O(N) space for O(1) expected lookup and frequency counting.<br/>"
                           "• <b>Floyd’s Cycle Detection (Tortoise & Hare):</b> Detects loops in linked lists using slow (1 step) and fast (2 steps) pointers in O(N) time and O(1) space.", body_style))

    story.append(Spacer(1, 10))

    # ==========================
    # SECTION 8: HR & BEHAVIORAL WINNING PITCH
    # ==========================
    story.append(Paragraph("8. HR & Behavioral Fitment (STAR Method)", h1_style))
    story.append(Paragraph("<b>The 90-Second 'Tell Me About Yourself':</b><br/>"
                           "<i>'I am a final-year Computer Science student at NIT Warangal. My primary technical focus is full-stack systems engineering, distributed architectures, and AI microservices. Recently, I built InClass—an anti-proxy attendance platform deployed on AWS using Node.js, FastAPI, and PostgreSQL with pgvector. I enjoy solving real-world friction points by designing secure, scalable architectures. I am excited about dsm-firmenich because the Hyderabad Global Delivery Center applies enterprise technology and data science directly to sustainable bioscience, nutrition, and consumer products.'</i><br/><br/>"
                           "<b>Smart Questions to Ask the Panel:</b><br/>"
                           "1. <i>'How does the Hyderabad Technology Center partner with business units to pilot new AI and digital transformation solutions?'</i><br/>"
                           "2. <i>'What are the typical technical roadmaps and mentorship structures for incoming Technology Trainees in their first 6 months?'</i>", body_style))

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"SUCCESS: PDF generated at {pdf_path}")
    return pdf_path

if __name__ == "__main__":
    build_pdf()

