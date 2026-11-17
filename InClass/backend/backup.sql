--
-- PostgreSQL database dump
--

\restrict 8vdbf2FXNrBakGwpoYvrXJv7f1gMgz28c0lQ3b7LOLdtupOkDSr9QFKnSlCSc2U

-- Dumped from database version 18.3
-- Dumped by pg_dump version 18.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: vector; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;


--
-- Name: EXTENSION vector; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION vector IS 'vector data type and ivfflat and hnsw access methods';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: attendance; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.attendance (
    id integer NOT NULL,
    session_id integer,
    student_id integer,
    course_id integer,
    status character varying(20) DEFAULT 'present'::character varying,
    marked_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    marked_by character varying(20) DEFAULT 'student'::character varying,
    face_verified boolean DEFAULT false,
    is_duplicate boolean DEFAULT false,
    notes text,
    CONSTRAINT attendance_marked_by_check CHECK (((marked_by)::text = ANY ((ARRAY['student'::character varying, 'faculty'::character varying, 'system'::character varying])::text[]))),
    CONSTRAINT attendance_status_check CHECK (((status)::text = ANY ((ARRAY['present'::character varying, 'absent'::character varying, 'late'::character varying, 'excused'::character varying])::text[])))
);


ALTER TABLE public.attendance OWNER TO postgres;

--
-- Name: attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.attendance_id_seq OWNER TO postgres;

--
-- Name: attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.attendance_id_seq OWNED BY public.attendance.id;


--
-- Name: biometric_face; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.biometric_face (
    id integer NOT NULL,
    user_id integer,
    encrypted_embedding text,
    embedding_version character varying(20) DEFAULT 'v1'::character varying,
    is_active boolean DEFAULT true,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.biometric_face OWNER TO postgres;

--
-- Name: biometric_face_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.biometric_face_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.biometric_face_id_seq OWNER TO postgres;

--
-- Name: biometric_face_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.biometric_face_id_seq OWNED BY public.biometric_face.id;


--
-- Name: classes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.classes (
    id integer NOT NULL,
    faculty_id integer NOT NULL,
    course_code character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    total_classes integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.classes OWNER TO postgres;

--
-- Name: classes_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.classes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.classes_id_seq OWNER TO postgres;

--
-- Name: classes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.classes_id_seq OWNED BY public.classes.id;


--
-- Name: colleges; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.colleges (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    country character varying(100) DEFAULT 'India'::character varying,
    state character varying(100),
    city character varying(100),
    type character varying(50) DEFAULT 'University'::character varying,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.colleges OWNER TO postgres;

--
-- Name: colleges_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.colleges_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.colleges_id_seq OWNER TO postgres;

--
-- Name: colleges_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.colleges_id_seq OWNED BY public.colleges.id;


--
-- Name: courses; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.courses (
    id integer NOT NULL,
    title character varying(255) NOT NULL,
    code character varying(50),
    description text,
    credits integer DEFAULT 3,
    faculty_id integer,
    college_id integer,
    department_id integer,
    section character varying(10),
    year_semester character varying(20),
    is_active boolean DEFAULT true,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.courses OWNER TO postgres;

--
-- Name: courses_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.courses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.courses_id_seq OWNER TO postgres;

--
-- Name: courses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.courses_id_seq OWNED BY public.courses.id;


--
-- Name: departments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.departments (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    code character varying(20),
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.departments OWNER TO postgres;

--
-- Name: departments_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.departments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.departments_id_seq OWNER TO postgres;

--
-- Name: departments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.departments_id_seq OWNED BY public.departments.id;


--
-- Name: duplicate_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.duplicate_reports (
    id integer NOT NULL,
    session_id integer,
    reported_by integer,
    description text,
    status character varying(20) DEFAULT 'pending'::character varying,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamp without time zone,
    CONSTRAINT duplicate_reports_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'resolved'::character varying])::text[])))
);


ALTER TABLE public.duplicate_reports OWNER TO postgres;

--
-- Name: duplicate_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.duplicate_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.duplicate_reports_id_seq OWNER TO postgres;

--
-- Name: duplicate_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.duplicate_reports_id_seq OWNED BY public.duplicate_reports.id;


--
-- Name: enrollments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.enrollments (
    id integer NOT NULL,
    student_id integer NOT NULL,
    class_id integer NOT NULL,
    enrolled_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.enrollments OWNER TO postgres;

--
-- Name: enrollments_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.enrollments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.enrollments_id_seq OWNER TO postgres;

--
-- Name: enrollments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.enrollments_id_seq OWNED BY public.enrollments.id;


--
-- Name: expired_code_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.expired_code_reports (
    id integer NOT NULL,
    student_id integer,
    session_id integer,
    reason text NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying,
    faculty_id integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    resolved_at timestamp without time zone,
    CONSTRAINT expired_code_reports_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);


ALTER TABLE public.expired_code_reports OWNER TO postgres;

--
-- Name: expired_code_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.expired_code_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.expired_code_reports_id_seq OWNER TO postgres;

--
-- Name: expired_code_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.expired_code_reports_id_seq OWNED BY public.expired_code_reports.id;


--
-- Name: medical_leaves; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.medical_leaves (
    id integer NOT NULL,
    student_id integer,
    from_date date NOT NULL,
    to_date date NOT NULL,
    reason text,
    certificate_url text,
    status character varying(20) DEFAULT 'pending'::character varying,
    reviewed_by integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT medical_leaves_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);


ALTER TABLE public.medical_leaves OWNER TO postgres;

--
-- Name: medical_leaves_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.medical_leaves_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.medical_leaves_id_seq OWNER TO postgres;

--
-- Name: medical_leaves_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.medical_leaves_id_seq OWNED BY public.medical_leaves.id;


--
-- Name: otps; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.otps (
    id integer NOT NULL,
    user_id integer,
    email character varying(255),
    otp_hash character varying(64) NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    is_used boolean DEFAULT false,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.otps OWNER TO postgres;

--
-- Name: otps_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.otps_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.otps_id_seq OWNER TO postgres;

--
-- Name: otps_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.otps_id_seq OWNED BY public.otps.id;


--
-- Name: registrations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.registrations (
    id integer NOT NULL,
    student_id integer,
    course_id integer,
    status character varying(20) DEFAULT 'pending'::character varying,
    registered_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT registrations_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);


ALTER TABLE public.registrations OWNER TO postgres;

--
-- Name: registrations_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.registrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.registrations_id_seq OWNER TO postgres;

--
-- Name: registrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.registrations_id_seq OWNED BY public.registrations.id;


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.sessions (
    id integer NOT NULL,
    course_id integer,
    faculty_id integer,
    session_code character varying(10),
    code_expires_at timestamp without time zone,
    started_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    ended_at timestamp without time zone,
    is_active boolean DEFAULT true,
    location character varying(255),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.sessions OWNER TO postgres;

--
-- Name: sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.sessions_id_seq OWNER TO postgres;

--
-- Name: sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.sessions_id_seq OWNED BY public.sessions.id;


--
-- Name: student_registrations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.student_registrations (
    id integer NOT NULL,
    student_id integer NOT NULL,
    course_id integer NOT NULL,
    faculty_id integer NOT NULL,
    status character varying(50) DEFAULT 'approved'::character varying NOT NULL,
    rejection_reason text,
    requested_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    reviewed_at timestamp without time zone,
    CONSTRAINT student_registrations_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);


ALTER TABLE public.student_registrations OWNER TO postgres;

--
-- Name: student_registrations_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.student_registrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.student_registrations_id_seq OWNER TO postgres;

--
-- Name: student_registrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.student_registrations_id_seq OWNED BY public.student_registrations.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.users (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    password character varying(255) NOT NULL,
    role character varying(50) NOT NULL,
    roll_no character varying(50),
    mobile_number character varying(20),
    country_code character varying(5) DEFAULT '+91'::character varying,
    gender character varying(20),
    date_of_birth date,
    address text,
    college character varying(255),
    department character varying(255),
    college_id integer,
    department_id integer,
    section character varying(10),
    year_semester character varying(20),
    college_id_number character varying(50),
    employee_id character varying(50),
    designation character varying(100),
    passport_photo_url text,
    face_enrolled boolean DEFAULT false,
    fingerprint_enrolled boolean DEFAULT false,
    embedding public.vector(512),
    is_active boolean DEFAULT true,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'faculty'::character varying, 'student'::character varying])::text[])))
);


ALTER TABLE public.users OWNER TO postgres;

--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.users_id_seq OWNER TO postgres;

--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: webauthn_credentials; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.webauthn_credentials (
    id integer NOT NULL,
    user_id integer,
    credential_id text NOT NULL,
    public_key text NOT NULL,
    sign_count integer DEFAULT 0,
    device_type character varying(50),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE public.webauthn_credentials OWNER TO postgres;

--
-- Name: webauthn_credentials_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.webauthn_credentials_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.webauthn_credentials_id_seq OWNER TO postgres;

--
-- Name: webauthn_credentials_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.webauthn_credentials_id_seq OWNED BY public.webauthn_credentials.id;


--
-- Name: attendance id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance ALTER COLUMN id SET DEFAULT nextval('public.attendance_id_seq'::regclass);


--
-- Name: biometric_face id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.biometric_face ALTER COLUMN id SET DEFAULT nextval('public.biometric_face_id_seq'::regclass);


--
-- Name: classes id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.classes ALTER COLUMN id SET DEFAULT nextval('public.classes_id_seq'::regclass);


--
-- Name: colleges id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.colleges ALTER COLUMN id SET DEFAULT nextval('public.colleges_id_seq'::regclass);


--
-- Name: courses id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.courses ALTER COLUMN id SET DEFAULT nextval('public.courses_id_seq'::regclass);


--
-- Name: departments id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.departments ALTER COLUMN id SET DEFAULT nextval('public.departments_id_seq'::regclass);


--
-- Name: duplicate_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.duplicate_reports ALTER COLUMN id SET DEFAULT nextval('public.duplicate_reports_id_seq'::regclass);


--
-- Name: enrollments id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.enrollments ALTER COLUMN id SET DEFAULT nextval('public.enrollments_id_seq'::regclass);


--
-- Name: expired_code_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expired_code_reports ALTER COLUMN id SET DEFAULT nextval('public.expired_code_reports_id_seq'::regclass);


--
-- Name: medical_leaves id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medical_leaves ALTER COLUMN id SET DEFAULT nextval('public.medical_leaves_id_seq'::regclass);


--
-- Name: otps id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.otps ALTER COLUMN id SET DEFAULT nextval('public.otps_id_seq'::regclass);


--
-- Name: registrations id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.registrations ALTER COLUMN id SET DEFAULT nextval('public.registrations_id_seq'::regclass);


--
-- Name: sessions id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sessions ALTER COLUMN id SET DEFAULT nextval('public.sessions_id_seq'::regclass);


--
-- Name: student_registrations id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_registrations ALTER COLUMN id SET DEFAULT nextval('public.student_registrations_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: webauthn_credentials id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.webauthn_credentials ALTER COLUMN id SET DEFAULT nextval('public.webauthn_credentials_id_seq'::regclass);


--
-- Data for Name: attendance; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.attendance (id, session_id, student_id, course_id, status, marked_at, marked_by, face_verified, is_duplicate, notes) FROM stdin;
1	1	2	1	present	2026-10-24 22:02:44.070912	student	t	f	Face score: 0.8351342082023621
\.


--
-- Data for Name: biometric_face; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.biometric_face (id, user_id, encrypted_embedding, embedding_version, is_active, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: classes; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.classes (id, faculty_id, course_code, title, total_classes, created_at) FROM stdin;
3	7	CS301	Data Structures & Algorithms	0	2026-10-24 21:56:05.7088
4	7	CS302	Operating Systems	0	2026-10-24 21:56:05.7088
5	8	CS401	Database Management Systems	0	2026-10-24 21:56:05.7088
6	9	EC201	Digital Signal Processing	0	2026-10-24 21:56:05.7088
\.


--
-- Data for Name: colleges; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.colleges (id, name, country, state, city, type, is_active, created_at) FROM stdin;
1	NIT Warangal	India	Telangana	Warangal	Institute	t	2026-10-21 22:09:17.561512
2	NIT Trichy	India	Tamil Nadu	Tiruchirappalli	Institute	t	2026-10-21 22:09:17.561512
3	NIT Surathkal	India	Karnataka	Mangalore	Institute	t	2026-10-21 22:09:17.561512
4	NIT Calicut	India	Kerala	Kozhikode	Institute	t	2026-10-21 22:09:17.561512
5	NIT Rourkela	India	Odisha	Rourkela	Institute	t	2026-10-21 22:09:17.561512
6	NIT Jaipur	India	Rajasthan	Jaipur	Institute	t	2026-10-21 22:09:17.561512
7	NIT Kurukshetra	India	Haryana	Kurukshetra	Institute	t	2026-10-21 22:09:17.561512
8	NIT Durgapur	India	West Bengal	Durgapur	Institute	t	2026-10-21 22:09:17.561512
9	NIT Silchar	India	Assam	Silchar	Institute	t	2026-10-21 22:09:17.561512
10	NIT Allahabad	India	Uttar Pradesh	Prayagraj	Institute	t	2026-10-21 22:09:17.561512
11	NIT Nagpur	India	Maharashtra	Nagpur	Institute	t	2026-10-21 22:09:17.561512
12	NIT Bhopal	India	Madhya Pradesh	Bhopal	Institute	t	2026-10-21 22:09:17.561512
13	NIT Patna	India	Bihar	Patna	Institute	t	2026-10-21 22:09:17.561512
14	NIT Raipur	India	Chhattisgarh	Raipur	Institute	t	2026-10-21 22:09:17.561512
15	NIT Srinagar	India	Jammu and Kashmir	Srinagar	Institute	t	2026-10-21 22:09:17.561512
16	NIT Hamirpur	India	Himachal Pradesh	Hamirpur	Institute	t	2026-10-21 22:09:17.561512
17	NIT Jalandhar	India	Punjab	Jalandhar	Institute	t	2026-10-21 22:09:17.561512
18	NIT Agartala	India	Tripura	Agartala	Institute	t	2026-10-21 22:09:17.561512
19	NIT Meghalaya	India	Meghalaya	Shillong	Institute	t	2026-10-21 22:09:17.561512
20	NIT Manipur	India	Manipur	Imphal	Institute	t	2026-10-21 22:09:17.561512
21	NIT Mizoram	India	Mizoram	Aizawl	Institute	t	2026-10-21 22:09:17.561512
22	NIT Nagaland	India	Nagaland	Dimapur	Institute	t	2026-10-21 22:09:17.561512
23	NIT Puducherry	India	Puducherry	Karaikal	Institute	t	2026-10-21 22:09:17.561512
24	NIT Sikkim	India	Sikkim	Ravangla	Institute	t	2026-10-21 22:09:17.561512
25	NIT Arunachal Pradesh	India	Arunachal Pradesh	Yupia	Institute	t	2026-10-21 22:09:17.561512
26	NIT Goa	India	Goa	Ponda	Institute	t	2026-10-21 22:09:17.561512
27	NIT Delhi	India	Delhi	New Delhi	Institute	t	2026-10-21 22:09:17.561512
28	NIT Andhra Pradesh	India	Andhra Pradesh	Tadepalligudem	Institute	t	2026-10-21 22:09:17.561512
29	NIT Uttarakhand	India	Uttarakhand	Srinagar	Institute	t	2026-10-21 22:09:17.561512
30	NIT Jamshedpur	India	Jharkhand	Jamshedpur	Institute	t	2026-10-21 22:09:17.561512
31	IIT Bombay	India	Maharashtra	Mumbai	Institute	t	2026-10-21 22:09:17.561512
32	IIT Delhi	India	Delhi	New Delhi	Institute	t	2026-10-21 22:09:17.561512
33	IIT Madras	India	Tamil Nadu	Chennai	Institute	t	2026-10-21 22:09:17.561512
34	IIT Kanpur	India	Uttar Pradesh	Kanpur	Institute	t	2026-10-21 22:09:17.561512
35	IIT Kharagpur	India	West Bengal	Kharagpur	Institute	t	2026-10-21 22:09:17.561512
36	IIT Roorkee	India	Uttarakhand	Roorkee	Institute	t	2026-10-21 22:09:17.561512
37	IIT Guwahati	India	Assam	Guwahati	Institute	t	2026-10-21 22:09:17.561512
38	IIT Hyderabad	India	Telangana	Hyderabad	Institute	t	2026-10-21 22:09:17.561512
39	IIT Indore	India	Madhya Pradesh	Indore	Institute	t	2026-10-21 22:09:17.561512
40	IIT Jodhpur	India	Rajasthan	Jodhpur	Institute	t	2026-10-21 22:09:17.561512
41	IIT Mandi	India	Himachal Pradesh	Mandi	Institute	t	2026-10-21 22:09:17.561512
42	IIT Patna	India	Bihar	Patna	Institute	t	2026-10-21 22:09:17.561512
43	IIT Ropar	India	Punjab	Ropar	Institute	t	2026-10-21 22:09:17.561512
44	IIT Bhubaneswar	India	Odisha	Bhubaneswar	Institute	t	2026-10-21 22:09:17.561512
45	IIT Gandhinagar	India	Gujarat	Gandhinagar	Institute	t	2026-10-21 22:09:17.561512
46	IIT Varanasi (BHU)	India	Uttar Pradesh	Varanasi	Institute	t	2026-10-21 22:09:17.561512
47	IIT Palakkad	India	Kerala	Palakkad	Institute	t	2026-10-21 22:09:17.561512
48	IIT Tirupati	India	Andhra Pradesh	Tirupati	Institute	t	2026-10-21 22:09:17.561512
49	IIT Dhanbad (ISM)	India	Jharkhand	Dhanbad	Institute	t	2026-10-21 22:09:17.561512
50	IIT Bhilai	India	Chhattisgarh	Bhilai	Institute	t	2026-10-21 22:09:17.561512
51	IIT Goa	India	Goa	Ponda	Institute	t	2026-10-21 22:09:17.561512
52	IIT Jammu	India	Jammu and Kashmir	Jammu	Institute	t	2026-10-21 22:09:17.561512
53	IIT Dharwad	India	Karnataka	Dharwad	Institute	t	2026-10-21 22:09:17.561512
54	IIM Ahmedabad	India	Gujarat	Ahmedabad	Institute	t	2026-10-21 22:09:17.561512
55	IIM Bangalore	India	Karnataka	Bangalore	Institute	t	2026-10-21 22:09:17.561512
56	IIM Calcutta	India	West Bengal	Kolkata	Institute	t	2026-10-21 22:09:17.561512
57	IIM Lucknow	India	Uttar Pradesh	Lucknow	Institute	t	2026-10-21 22:09:17.561512
58	IIM Kozhikode	India	Kerala	Kozhikode	Institute	t	2026-10-21 22:09:17.561512
59	IIM Indore	India	Madhya Pradesh	Indore	Institute	t	2026-10-21 22:09:17.561512
60	IIM Shillong	India	Meghalaya	Shillong	Institute	t	2026-10-21 22:09:17.561512
61	IIM Rohtak	India	Haryana	Rohtak	Institute	t	2026-10-21 22:09:17.561512
62	IIM Ranchi	India	Jharkhand	Ranchi	Institute	t	2026-10-21 22:09:17.561512
63	IIM Raipur	India	Chhattisgarh	Raipur	Institute	t	2026-10-21 22:09:17.561512
64	IIM Trichy	India	Tamil Nadu	Tiruchirappalli	Institute	t	2026-10-21 22:09:17.561512
65	IIM Udaipur	India	Rajasthan	Udaipur	Institute	t	2026-10-21 22:09:17.561512
66	IIM Kashipur	India	Uttarakhand	Kashipur	Institute	t	2026-10-21 22:09:17.561512
67	IIM Nagpur	India	Maharashtra	Nagpur	Institute	t	2026-10-21 22:09:17.561512
68	IIM Visakhapatnam	India	Andhra Pradesh	Visakhapatnam	Institute	t	2026-10-21 22:09:17.561512
69	IIM Bodh Gaya	India	Bihar	Bodh Gaya	Institute	t	2026-10-21 22:09:17.561512
70	IIM Sirmaur	India	Himachal Pradesh	Sirmaur	Institute	t	2026-10-21 22:09:17.561512
71	IIM Sambalpur	India	Odisha	Sambalpur	Institute	t	2026-10-21 22:09:17.561512
72	IIM Jammu	India	Jammu and Kashmir	Jammu	Institute	t	2026-10-21 22:09:17.561512
73	IIM Amritsar	India	Punjab	Amritsar	Institute	t	2026-10-21 22:09:17.561512
74	Indian Institute of Science	India	Karnataka	Bangalore	Institute	t	2026-10-21 22:09:17.561512
75	BITS Pilani	India	Rajasthan	Pilani	Institute	t	2026-10-21 22:09:17.561512
76	BITS Hyderabad	India	Telangana	Hyderabad	Institute	t	2026-10-21 22:09:17.561512
77	BITS Goa	India	Goa	Goa	Institute	t	2026-10-21 22:09:17.561512
78	BITS Mumbai	India	Maharashtra	Mumbai	Institute	t	2026-10-21 22:09:17.561512
79	VIT Vellore	India	Tamil Nadu	Vellore	University	t	2026-10-21 22:09:17.561512
80	VIT Chennai	India	Tamil Nadu	Chennai	University	t	2026-10-21 22:09:17.561512
81	VIT Amaravati	India	Andhra Pradesh	Amaravati	University	t	2026-10-21 22:09:17.561512
82	VIT Bhopal	India	Madhya Pradesh	Bhopal	University	t	2026-10-21 22:09:17.561512
83	Manipal Institute of Technology	India	Karnataka	Manipal	Institute	t	2026-10-21 22:09:17.561512
84	SRM Institute of Science and Technology	India	Tamil Nadu	Chennai	University	t	2026-10-21 22:09:17.561512
85	Amrita Vishwa Vidyapeetham	India	Tamil Nadu	Coimbatore	University	t	2026-10-21 22:09:17.561512
86	Thapar Institute of Engineering	India	Punjab	Patiala	Institute	t	2026-10-21 22:09:17.561512
87	SASTRA University	India	Tamil Nadu	Thanjavur	University	t	2026-10-21 22:09:17.561512
88	PSG College of Technology	India	Tamil Nadu	Coimbatore	College	t	2026-10-21 22:09:17.561512
89	SSN College of Engineering	India	Tamil Nadu	Chennai	College	t	2026-10-21 22:09:17.561512
90	RV College of Engineering	India	Karnataka	Bangalore	College	t	2026-10-21 22:09:17.561512
91	PES University	India	Karnataka	Bangalore	University	t	2026-10-21 22:09:17.561512
92	BMS College of Engineering	India	Karnataka	Bangalore	College	t	2026-10-21 22:09:17.561512
93	MSRIT	India	Karnataka	Bangalore	Institute	t	2026-10-21 22:09:17.561512
94	Jadavpur University	India	West Bengal	Kolkata	University	t	2026-10-21 22:09:17.561512
95	Anna University	India	Tamil Nadu	Chennai	University	t	2026-10-21 22:09:17.561512
96	Osmania University	India	Telangana	Hyderabad	University	t	2026-10-21 22:09:17.561512
97	University of Hyderabad	India	Telangana	Hyderabad	University	t	2026-10-21 22:09:17.561512
98	JNTU Hyderabad	India	Telangana	Hyderabad	University	t	2026-10-21 22:09:17.561512
99	JNTU Kakinada	India	Andhra Pradesh	Kakinada	University	t	2026-10-21 22:09:17.561512
100	JNTU Anantapur	India	Andhra Pradesh	Anantapur	University	t	2026-10-21 22:09:17.561512
101	Andhra University	India	Andhra Pradesh	Visakhapatnam	University	t	2026-10-21 22:09:17.561512
102	Sri Venkateswara University	India	Andhra Pradesh	Tirupati	University	t	2026-10-21 22:09:17.561512
103	Kakatiya University	India	Telangana	Warangal	University	t	2026-10-21 22:09:17.561512
104	University of Delhi	India	Delhi	New Delhi	University	t	2026-10-21 22:09:17.561512
105	Jawaharlal Nehru University	India	Delhi	New Delhi	University	t	2026-10-21 22:09:17.561512
106	University of Mumbai	India	Maharashtra	Mumbai	University	t	2026-10-21 22:09:17.561512
107	Pune University	India	Maharashtra	Pune	University	t	2026-10-21 22:09:17.561512
108	University of Calcutta	India	West Bengal	Kolkata	University	t	2026-10-21 22:09:17.561512
109	University of Madras	India	Tamil Nadu	Chennai	University	t	2026-10-21 22:09:17.561512
110	Bangalore University	India	Karnataka	Bangalore	University	t	2026-10-21 22:09:17.561512
111	Kerala University	India	Kerala	Thiruvananthapuram	University	t	2026-10-21 22:09:17.561512
112	Calicut University	India	Kerala	Malappuram	University	t	2026-10-21 22:09:17.561512
113	Cochin University of Science and Technology	India	Kerala	Kochi	University	t	2026-10-21 22:09:17.561512
114	Gujarat University	India	Gujarat	Ahmedabad	University	t	2026-10-21 22:09:17.561512
115	Rajasthan University	India	Rajasthan	Jaipur	University	t	2026-10-21 22:09:17.561512
116	Panjab University	India	Punjab	Chandigarh	University	t	2026-10-21 22:09:17.561512
117	Banaras Hindu University	India	Uttar Pradesh	Varanasi	University	t	2026-10-21 22:09:17.561512
118	Aligarh Muslim University	India	Uttar Pradesh	Aligarh	University	t	2026-10-21 22:09:17.561512
119	Hyderabad Central University	India	Telangana	Hyderabad	University	t	2026-10-21 22:09:17.561512
120	Massachusetts Institute of Technology	USA	Massachusetts	Cambridge	Institute	t	2026-10-21 22:09:17.561512
121	Stanford University	USA	California	Stanford	University	t	2026-10-21 22:09:17.561512
122	Harvard University	USA	Massachusetts	Cambridge	University	t	2026-10-21 22:09:17.561512
123	California Institute of Technology	USA	California	Pasadena	Institute	t	2026-10-21 22:09:17.561512
124	Carnegie Mellon University	USA	Pennsylvania	Pittsburgh	University	t	2026-10-21 22:09:17.561512
125	University of California Berkeley	USA	California	Berkeley	University	t	2026-10-21 22:09:17.561512
126	Princeton University	USA	New Jersey	Princeton	University	t	2026-10-21 22:09:17.561512
127	Yale University	USA	Connecticut	New Haven	University	t	2026-10-21 22:09:17.561512
128	Columbia University	USA	New York	New York	University	t	2026-10-21 22:09:17.561512
129	University of Chicago	USA	Illinois	Chicago	University	t	2026-10-21 22:09:17.561512
130	University of Pennsylvania	USA	Pennsylvania	Philadelphia	University	t	2026-10-21 22:09:17.561512
131	Cornell University	USA	New York	Ithaca	University	t	2026-10-21 22:09:17.561512
132	Johns Hopkins University	USA	Maryland	Baltimore	University	t	2026-10-21 22:09:17.561512
133	University of Michigan	USA	Michigan	Ann Arbor	University	t	2026-10-21 22:09:17.561512
134	University of California Los Angeles	USA	California	Los Angeles	University	t	2026-10-21 22:09:17.561512
135	New York University	USA	New York	New York	University	t	2026-10-21 22:09:17.561512
136	Duke University	USA	North Carolina	Durham	University	t	2026-10-21 22:09:17.561512
137	Northwestern University	USA	Illinois	Evanston	University	t	2026-10-21 22:09:17.561512
138	Georgia Institute of Technology	USA	Georgia	Atlanta	Institute	t	2026-10-21 22:09:17.561512
139	University of Texas Austin	USA	Texas	Austin	University	t	2026-10-21 22:09:17.561512
140	University of Oxford	UK	England	Oxford	University	t	2026-10-21 22:09:17.561512
141	University of Cambridge	UK	England	Cambridge	University	t	2026-10-21 22:09:17.561512
142	Imperial College London	UK	England	London	College	t	2026-10-21 22:09:17.561512
143	University College London	UK	England	London	University	t	2026-10-21 22:09:17.561512
144	London School of Economics	UK	England	London	School	t	2026-10-21 22:09:17.561512
145	University of Edinburgh	UK	Scotland	Edinburgh	University	t	2026-10-21 22:09:17.561512
146	University of Manchester	UK	England	Manchester	University	t	2026-10-21 22:09:17.561512
147	Kings College London	UK	England	London	College	t	2026-10-21 22:09:17.561512
148	University of Melbourne	Australia	Victoria	Melbourne	University	t	2026-10-21 22:09:17.561512
149	Australian National University	Australia	ACT	Canberra	University	t	2026-10-21 22:09:17.561512
150	University of Sydney	Australia	New South Wales	Sydney	University	t	2026-10-21 22:09:17.561512
151	University of Queensland	Australia	Queensland	Brisbane	University	t	2026-10-21 22:09:17.561512
152	UNSW Sydney	Australia	New South Wales	Sydney	University	t	2026-10-21 22:09:17.561512
153	University of Toronto	Canada	Ontario	Toronto	University	t	2026-10-21 22:09:17.561512
154	McGill University	Canada	Quebec	Montreal	University	t	2026-10-21 22:09:17.561512
155	University of British Columbia	Canada	British Columbia	Vancouver	University	t	2026-10-21 22:09:17.561512
156	University of Waterloo	Canada	Ontario	Waterloo	University	t	2026-10-21 22:09:17.561512
157	National University of Singapore	Singapore	\N	Singapore	University	t	2026-10-21 22:09:17.561512
158	Nanyang Technological University	Singapore	\N	Singapore	University	t	2026-10-21 22:09:17.561512
159	ETH Zurich	Switzerland	\N	Zurich	Institute	t	2026-10-21 22:09:17.561512
160	Technical University of Munich	Germany	Bavaria	Munich	University	t	2026-10-21 22:09:17.561512
161	University of Tokyo	Japan	Tokyo	Tokyo	University	t	2026-10-21 22:09:17.561512
162	Peking University	China	Beijing	Beijing	University	t	2026-10-21 22:09:17.561512
163	Tsinghua University	China	Beijing	Beijing	University	t	2026-10-21 22:09:17.561512
210	National Institute of Technology, Warangal	India	Telangana	Warangal	Institute	t	2026-10-24 21:54:09.766967
\.


--
-- Data for Name: courses; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.courses (id, title, code, description, credits, faculty_id, college_id, department_id, section, year_semester, is_active, created_at) FROM stdin;
1	DBMS	CS401	\N	3	7	\N	\N	\N	\N	t	2026-10-24 22:00:35.757696
\.


--
-- Data for Name: departments; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.departments (id, name, code, description, is_active, created_at) FROM stdin;
1	Computer Science and Engineering	CSE	Computer Science and Engineering	t	2026-10-21 22:09:17.557219
2	Electrical Engineering	EE	Electrical and Electronics Engineering	t	2026-10-21 22:09:17.557219
3	Mechanical Engineering	ME	Mechanical Engineering	t	2026-10-21 22:09:17.557219
4	Civil Engineering	CE	Civil Engineering	t	2026-10-21 22:09:17.557219
5	Chemical Engineering	CHE	Chemical Engineering	t	2026-10-21 22:09:17.557219
6	Aerospace Engineering	AE	Aerospace and Aeronautical Engineering	t	2026-10-21 22:09:17.557219
7	Biomedical Engineering	BME	Biomedical and Bioengineering	t	2026-10-21 22:09:17.557219
8	Mathematics	MATH	Mathematics and Applied Mathematics	t	2026-10-21 22:09:17.557219
9	Physics	PHY	Physics and Applied Physics	t	2026-10-21 22:09:17.557219
10	Chemistry	CHEM	Chemistry and Chemical Sciences	t	2026-10-21 22:09:17.557219
11	Biology	BIO	Biological Sciences	t	2026-10-21 22:09:17.557219
12	Biotechnology	BT	Biotechnology and Life Sciences	t	2026-10-21 22:09:17.557219
13	Information Technology	IT	Information Technology	t	2026-10-21 22:09:17.557219
14	Electronics and Communication Engineering	ECE	Electronics and Communication Engineering	t	2026-10-21 22:09:17.557219
15	Data Science	DS	Data Science and Analytics	t	2026-10-21 22:09:17.557219
16	Artificial Intelligence	AI	Artificial Intelligence and Machine Learning	t	2026-10-21 22:09:17.557219
17	Cybersecurity	CSEC	Cybersecurity and Information Security	t	2026-10-21 22:09:17.557219
18	Software Engineering	SE	Software Engineering	t	2026-10-21 22:09:17.557219
19	Business Administration	MBA	Business Administration and Management	t	2026-10-21 22:09:17.557219
20	Economics	ECON	Economics and Finance	t	2026-10-21 22:09:17.557219
21	English	ENG	English Language and Literature	t	2026-10-21 22:09:17.557219
22	History	HIST	History and Social Sciences	t	2026-10-21 22:09:17.557219
23	Psychology	PSY	Psychology and Behavioral Sciences	t	2026-10-21 22:09:17.557219
24	Architecture	ARCH	Architecture and Design	t	2026-10-21 22:09:17.557219
25	Pharmacy	PHARM	Pharmaceutical Sciences	t	2026-10-21 22:09:17.557219
26	Medicine	MED	Medical Sciences	t	2026-10-21 22:09:17.557219
27	Law	LAW	Law and Legal Studies	t	2026-10-21 22:09:17.557219
28	Education	EDU	Education and Teaching	t	2026-10-21 22:09:17.557219
29	Environmental Science	ENV	Environmental Science and Engineering	t	2026-10-21 22:09:17.557219
30	Materials Science	MS	Materials Science and Engineering	t	2026-10-21 22:09:17.557219
\.


--
-- Data for Name: duplicate_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.duplicate_reports (id, session_id, reported_by, description, status, created_at, resolved_at) FROM stdin;
\.


--
-- Data for Name: enrollments; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.enrollments (id, student_id, class_id, enrolled_at) FROM stdin;
1	10	3	2026-10-24 21:56:05.7088
2	10	4	2026-10-24 21:56:05.7088
3	11	3	2026-10-24 21:56:05.7088
4	11	4	2026-10-24 21:56:05.7088
5	12	6	2026-10-24 21:56:05.7088
\.


--
-- Data for Name: expired_code_reports; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.expired_code_reports (id, student_id, session_id, reason, status, faculty_id, created_at, resolved_at) FROM stdin;
\.


--
-- Data for Name: medical_leaves; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.medical_leaves (id, student_id, from_date, to_date, reason, certificate_url, status, reviewed_by, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: otps; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.otps (id, user_id, email, otp_hash, expires_at, is_used, created_at) FROM stdin;
\.


--
-- Data for Name: registrations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.registrations (id, student_id, course_id, status, registered_at, updated_at) FROM stdin;
1	2	1	approved	2026-10-24 22:00:48.50173	2026-10-24 22:01:13.813086
2	13	1	pending	2026-11-11 07:21:33.730153	2026-11-11 07:21:33.730153
\.


--
-- Data for Name: sessions; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.sessions (id, course_id, faculty_id, session_code, code_expires_at, started_at, ended_at, is_active, location, created_at) FROM stdin;
1	1	7	59AD26	2026-10-24 22:06:44.132	2026-10-24 22:01:44.133577	\N	f	\N	2026-10-24 22:01:44.133577
2	1	7	0F842F	2026-10-25 17:39:06.077	2026-10-25 17:34:06.0807	\N	f	\N	2026-10-25 17:34:06.0807
\.


--
-- Data for Name: student_registrations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.student_registrations (id, student_id, course_id, faculty_id, status, rejection_reason, requested_at, reviewed_at) FROM stdin;
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.users (id, name, email, password, role, roll_no, mobile_number, country_code, gender, date_of_birth, address, college, department, college_id, department_id, section, year_semester, college_id_number, employee_id, designation, passport_photo_url, face_enrolled, fingerprint_enrolled, embedding, is_active, created_at, updated_at) FROM stdin;
2	Siddharth P	siddharthpulugujja@gmail.com	$2b$10$SkGleCB/Hv/YVngyDweatec37em2CwpZla4Ru/Y0nMROCPchtE9uO	student	23csb0a46	9154750857	+91	\N	\N	\N	\N	\N	1	1	\N	\N	\N	\N	\N	\N	t	f	[0.043657355,-0.0033453808,-0.013410091,-0.024282008,-0.03997502,-0.016231174,0.045568787,-0.00071675563,0.0003603325,-0.027316224,0.07214977,0.0423493,-0.047619425,0.06253947,-0.031858798,0.081522785,0.015968874,-0.07966599,-0.00952699,0.077356875,-0.058057766,0.028808767,-0.019667637,0.025716847,-0.07302587,-0.052466065,0.04117259,-0.06158077,0.010844854,-0.067545526,-0.016110413,0.032297727,0.015682233,-0.0024840855,-0.009657302,-0.00085921306,-0.015973462,0.014864542,-0.044778157,0.044112712,-0.049104676,-0.014328411,-0.0125178285,0.00077288586,-0.02885852,-0.08939013,0.053813323,0.027358012,0.052206524,0.03887359,0.0009043957,0.0137413135,-0.03534263,0.038513854,-0.06509112,0.0150201265,-0.003312378,-0.012647639,0.047389332,-0.061119862,-0.044360545,-0.050294384,0.007877633,-0.053474624,-0.04390792,-0.0047743716,-0.061980527,-0.025227752,0.00982149,0.040064037,-0.019828208,0.027357234,0.023848232,-0.032312274,0.009158225,-0.020379787,0.04744573,0.016130531,0.053150687,0.018256856,0.0022618934,-0.125365,-0.008476965,-0.016973272,-0.04171764,0.033293866,-0.013059479,0.05763144,-0.024059549,-0.101575986,0.006407308,-0.016325966,-0.064206935,-0.047413833,-0.029994406,-0.03830205,-0.08039417,-0.049142487,0.056634877,0.04938237,-0.03928541,0.026098996,-0.018746804,0.06540806,0.06631739,0.014604496,-0.0016569945,-0.03159938,0.08479057,0.013821834,0.00794656,0.0124193635,0.006821891,-0.06346511,0.047738623,0.034387965,-0.046511225,-0.05798814,-0.0359693,0.025516909,-0.007328654,0.037607588,0.05016301,0.031585556,-0.007341566,-0.025860898,-0.032035686,0.04241991,0.022307856,0.0013922508,-0.023566827,-0.01065166,0.022412397,0.033720247,-0.011461088,0.047252733,0.020423105,-0.0018227556,0.012935175,-0.048184246,-0.07242,0.004768548,-0.054363474,0.048111446,-0.051473286,0.042042803,0.007789984,0.011999174,-0.0067312224,-0.07132707,-0.017228466,-0.052368723,-0.033150557,0.015272083,-0.005475164,-0.0039931796,-0.05429948,-0.024972247,0.10500018,0.039881594,-0.04055008,-0.008817103,-0.02258071,-0.045746647,-0.07404832,0.0064855227,0.046181962,-0.023389058,-0.046411775,-0.05895089,0.041734837,-0.027691199,-0.0027491744,0.04743064,-0.044025153,0.011986428,0.041339196,-0.07241868,0.08100421,0.01012846,-0.03940681,0.081249006,-0.027003175,-0.02968972,-0.05233771,-0.056764625,0.0042398553,-0.03581968,0.093677714,0.0061331303,-0.012363403,0.0039537265,0.023869466,0.049116436,0.0013927455,-0.0091832895,0.064532325,0.02731253,-0.014953536,0.055147666,0.03362984,0.04273692,0.00089605106,0.0346991,-0.043619327,-0.027440432,-0.02542019,0.030413445,-0.06019345,-0.06950547,0.04788827,0.07405459,0.00055298454,0.06463758,-0.026832005,0.00088400533,-0.078115195,-0.078624845,0.009335936,0.025149725,0.02874709,0.0034103845,-0.07479424,0.032424632,0.04368859,0.0051271985,-0.015804308,0.031467285,0.049678493,-0.003422528,-0.0061398777,-0.04464813,-0.027949475,-0.00957758,-0.06829656,0.017970093,0.039743457,-0.010456541,0.023693476,-0.06691305,-0.057300944,0.037759162,-0.10018707,-0.07418902,-0.04174466,0.04008751,0.019551992,0.07912783,0.033525642,-0.062229834,-0.019260773,-0.031506177,-0.0146572525,-0.036145642,0.08507711,0.008169602,0.052365422,0.005597841,-0.008051264,-0.031248257,-0.011010216,-0.061988395,0.012400707,-0.016256915,0.02984633,-0.042193785,-0.11153312,0.0009103652,-0.023538651,-0.04275708,-0.022722302,0.003431066,-0.016703403,-0.040896785,-0.028510962,-0.0032788883,0.0076846774,-0.031186122,-0.0034295593,0.06140062,0.03616994,-0.056075267,0.055276286,0.035700303,-0.008743682,0.024882695,-0.04148496,0.0011131286,0.07603194,-0.0022081519,0.048555102,-0.0024893044,-0.030116206,-0.06985279,-0.021179968,-0.024917865,0.0118011935,0.13326575,-0.026145441,0.016426092,-0.030046392,0.0046059815,0.052090112,-0.0047982954,0.1281457,0.016895095,-0.036830757,-0.041805442,-0.050365273,-0.041283697,-0.028840838,0.00426289,0.04927985,-0.05142636,0.047878075,-0.045382984,0.06536661,0.069126844,0.029632695,-0.034073826,0.074480824,-0.0671549,0.036831293,-0.026884474,-0.025368145,-0.0030664362,-0.0024556674,-0.014011298,-0.09828816,-0.014884859,0.008719332,0.0018353441,0.010251257,0.015140345,0.030164415,0.010959001,-0.052069582,-0.018022068,-0.008856509,0.047083795,0.02394515,0.085876055,-0.08914546,-0.08820392,-0.101203084,0.019996878,-0.0113510415,-0.047291405,-0.080626614,0.07063946,-0.008241651,0.0062301666,-0.072838806,-0.0222706,-0.07088032,0.005913165,-0.065877095,0.047532316,-0.012845312,0.012541435,0.034510475,0.0055051097,-0.07435291,0.0077808993,-0.011669409,0.08391519,-0.059669968,-0.0045583113,-0.04050867,0.03713953,0.0045471885,0.0016346687,-0.027591335,0.097822934,0.056853864,0.017145231,0.008892007,-0.080493264,0.05137667,-0.02875807,0.027979873,0.011350481,-0.018737527,-0.14066361,0.07250209,-0.050130587,0.05961433,0.03532584,0.031758934,0.05062486,0.018054347,0.032144867,-0.00023883018,0.0322731,-0.059328835,0.058050517,-0.020969661,-0.01059368,-0.07453677,0.014936677,-0.0037065125,-0.01576345,-8.111333e-05,0.059142284,-0.004073985,-0.03852824,-0.084364906,0.01965643,0.02343514,0.051492926,-0.025336958,-0.0015203992,-0.024608115,-0.034379482,0.016046407,-0.022196708,-0.09823748,0.043201875,-0.06502048,-0.014444447,0.0078487275,0.027407873,0.005550978,-0.05210316,-0.004517104,-0.059653815,-0.042920694,0.033664502,-0.012772514,-0.0074249767,0.0035048968,-0.014869369,-0.024069274,-0.019925926,0.09726468,0.027571946,0.02148526,0.008323453,0.044805914,0.050152615,-0.037132382,-0.01555869,-0.03175957,0.008429774,0.026643693,-0.055914633,-0.017929269,0.022989418,0.03630468,0.06104144,0.0319244,-0.057142537,-0.0063044084,0.02149625,-0.026507482,-6.326925e-05,0.0082057165,0.07545252,-0.015534277,0.060650304,0.06125732,0.00272299,-0.015926717,0.003405773,-0.0036650645,0.042273562,0.028300757,-0.044400062,-0.008354181,0.015235111,-0.07371336,-0.025980812,0.007394424,0.033328187,-0.004661923,0.058924347,0.053105034,-0.08807083,-0.06727699,0.059433427,0.046448495,-0.027065141,-0.04566492,-0.011642894,0.052337445,-0.024217509,-0.040372662,0.010949002,-0.0711705,-0.007444053,0.04501706,-0.062108472,0.028458718,0.051551715,0.044727176,0.006630217,-0.029495241,-0.06546321,0.08249136,0.005113951,0.016213998,0.0931286,0.057614632,0.027362145,-0.06839061,0.047105566,0.070646755,0.0017695109,-0.00986876,0.06455057,-0.11786666,-0.021701798]	t	2026-10-22 14:26:03.372167	2026-10-22 14:26:03.372167
7	Dr. K. Ramesh	ramesh.cse@nitw.ac.in	$2b$10$3fFQ1bq2ll.xMw0lI4GrVu.Otu3WkO469g2UC4WhugVKviU6Zv2HG	faculty	FAC-CSE-001	9876543210	+91	\N	\N	\N	\N	\N	1	1	\N	\N	\N	\N	\N	\N	f	f	\N	t	2026-10-24 21:56:05.7088	2026-10-24 21:56:05.7088
8	Dr. P. Suresh	suresh.cse@nitw.ac.in	$2b$10$3fFQ1bq2ll.xMw0lI4GrVu.Otu3WkO469g2UC4WhugVKviU6Zv2HG	faculty	FAC-CSE-002	9876543211	+91	\N	\N	\N	\N	\N	1	1	\N	\N	\N	\N	\N	\N	f	f	\N	t	2026-10-24 21:56:05.7088	2026-10-24 21:56:05.7088
9	Dr. S. Anitha	anitha.ece@nitw.ac.in	$2b$10$3fFQ1bq2ll.xMw0lI4GrVu.Otu3WkO469g2UC4WhugVKviU6Zv2HG	faculty	FAC-ECE-001	9876543212	+91	\N	\N	\N	\N	\N	1	14	\N	\N	\N	\N	\N	\N	f	f	\N	t	2026-10-24 21:56:05.7088	2026-10-24 21:56:05.7088
10	Rahul Sharma	rahul.21cs@nitw.ac.in	$2b$10$3fFQ1bq2ll.xMw0lI4GrVu.Otu3WkO469g2UC4WhugVKviU6Zv2HG	student	21CS01	9123456780	+91	\N	\N	\N	\N	\N	1	1	\N	\N	\N	\N	\N	\N	f	f	\N	t	2026-10-24 21:56:05.7088	2026-10-24 21:56:05.7088
11	Pooja Reddy	pooja.21cs@nitw.ac.in	$2b$10$3fFQ1bq2ll.xMw0lI4GrVu.Otu3WkO469g2UC4WhugVKviU6Zv2HG	student	21CS02	9123456781	+91	\N	\N	\N	\N	\N	1	1	\N	\N	\N	\N	\N	\N	f	f	\N	t	2026-10-24 21:56:05.7088	2026-10-24 21:56:05.7088
12	Vikas Verma	vikas.21ec@nitw.ac.in	$2b$10$3fFQ1bq2ll.xMw0lI4GrVu.Otu3WkO469g2UC4WhugVKviU6Zv2HG	student	21EC01	9123456782	+91	\N	\N	\N	\N	\N	1	14	\N	\N	\N	\N	\N	\N	f	f	\N	t	2026-10-24 21:56:05.7088	2026-10-24 21:56:05.7088
13	Pulugujja Siddharth	ps23csb0a46@student.nitw.ac.in	$2b$10$/IRWgvDSsEXhE4NRsk.0tuuWGUn8hCrHamPeZuPU4AiSzMFwnlMGS	student	23csb0a47	9154750857	+91	\N	\N	\N	\N	\N	1	1	\N	\N	\N	\N	\N	/uploads/photo-1794381661940-965141837.png	t	f	[0.06112961,-0.0358799,-0.0076273964,-0.046322707,-0.05798319,-0.035042733,0.0046205036,-0.033977795,-0.044503853,-0.033011816,0.05163112,0.039163716,-0.024576016,0.025579229,-0.08556041,0.081718214,0.022344215,-0.031256508,0.032891117,0.04046642,-0.057651054,0.06893362,-0.06707512,0.041051675,-0.023344904,-0.055630326,0.05035808,0.025125219,0.024219936,0.005878131,0.031837415,0.009312396,0.022439346,-0.009347961,-0.010620936,-0.0042712754,0.04886384,-0.054349426,-0.053358532,0.046946254,-0.026102519,-0.036618996,-0.06443109,0.07200731,0.010872122,-0.12391497,-0.004597855,0.06627328,0.03052884,0.046965145,0.01851156,0.009586101,0.022428233,-0.0026098606,-0.09847458,-0.010746003,-0.028132178,-0.052948896,0.019492395,-0.07140209,-0.04067765,-0.043897938,-0.0027149364,-0.03409666,-0.013068839,-0.012039378,-0.071505494,-0.019436011,0.02124977,0.022685671,-0.014740508,-0.035774723,0.013387825,-0.016241016,-0.0031601882,0.044804413,0.054225236,-0.007336545,0.04081831,0.008977008,0.022201177,-0.08692963,0.045879576,0.091463044,0.0066851485,0.026804294,-0.02905184,0.09646885,0.0024181595,-0.10842132,-0.016838137,-0.03149007,-0.0323293,-0.027981928,0.007736785,-0.053283118,-0.057498645,-0.0068576573,0.042844947,0.049570154,-0.019671174,0.013534372,-0.0018897009,0.0077162418,0.069309205,-0.024132146,-0.018652007,-0.0678515,0.047555845,0.0026497627,0.03403986,0.03764442,0.015535638,-0.110425554,0.06199981,0.04717114,0.007680106,-0.035859786,-0.011254235,0.013786344,-0.005399309,0.08376023,0.02807438,0.032953907,0.011261612,-0.039856326,-0.014130415,0.0058788555,-0.056280658,-0.0015609814,-0.011085881,0.06131691,0.028415427,0.042754777,-0.03455593,-0.0015431725,-0.004171919,0.02198309,-0.022847475,-0.024305819,-0.06275798,0.008527878,-0.076128334,-0.0027579872,-0.08884479,-0.00095164235,0.017291501,-0.0360575,0.014750669,-0.09013691,-0.012805571,-0.031754557,0.008086839,0.066788584,-0.035303455,0.027575696,-0.044479087,-0.07484147,0.094213374,0.004607308,0.03545335,-0.024082998,-0.06341345,-0.03093387,-0.050784454,-0.025429752,0.044524003,-0.07601564,-0.032428663,-0.06493566,0.078954384,-0.040384814,0.02543477,0.06639301,-0.030654185,-0.009679984,-0.025331534,-0.04972415,0.056804106,0.03554822,-0.009574274,0.07213779,-0.0010613932,-0.029333673,-0.03639378,0.004561401,-0.029387554,-0.08136881,0.056472596,-0.019746423,0.007832211,0.0019734872,0.009245956,0.058170535,0.010606952,0.014219304,0.03692847,0.035269167,0.007828615,-0.015193918,-0.018633887,0.0077605117,0.041361567,0.067757905,-0.058614083,-0.0109830005,0.030533668,0.020983359,-0.050425537,-0.09129316,0.04547814,0.077972755,0.003535808,0.029715333,0.014235286,-0.015083791,-0.036616467,-0.052807756,-0.05320275,-0.04150232,-0.014090025,-0.02198158,-0.03741222,0.03639002,0.050811466,-0.007185591,-0.020715822,0.021696543,0.06348776,0.0052161156,0.027831573,-0.04889658,-0.022823937,-0.017263269,-0.115084596,-0.03563055,0.014226298,-0.013660161,0.010055252,-0.07097276,-0.021671774,0.052364286,-0.09349578,-0.054314252,-0.0028442682,-0.00624096,-0.014374898,0.069131374,0.048517216,-0.09831279,0.017690694,-0.025074642,0.07775419,-0.042407252,0.018888846,0.0145979095,0.005017477,-0.04694551,-0.020319642,-0.03895085,0.03257434,-0.060391802,0.04597691,-0.030534688,-0.03556238,-0.0029172555,-0.06998787,0.03468477,-0.013289259,-0.020481976,-0.018171862,0.029086307,-0.024683159,-0.027432295,-0.010985315,0.024662653,-0.053179108,-0.026676005,0.028911212,0.04239543,0.0013026858,-0.033977922,0.06797367,0.04843279,0.00012777158,-0.044273265,-0.07438496,0.013765043,0.080355845,-0.020061528,0.032529935,0.0699068,0.004599214,-0.07507493,0.008060826,-0.01652345,0.030024704,0.08323915,-0.00081292697,0.058755346,-0.07352364,0.0017273442,-0.0015146756,-0.036386896,0.05792086,0.02770932,-0.084800445,-0.08084839,-0.07421515,0.0024167325,-0.041776016,0.0062469966,0.04799435,-0.08701423,0.029420737,-0.025805611,0.07046622,0.1149018,0.025078533,-0.030913383,0.053298485,-0.05868099,0.0489441,-0.014600262,0.025843076,0.0045847567,-0.033171464,0.011695801,-0.045883864,0.049967557,0.0021993308,-0.049466476,-0.023674909,0.025408115,0.021260954,0.004307431,-0.03639052,-0.036712077,0.04185697,0.06600358,-0.001519893,0.060135234,-0.042405713,-0.09934157,-0.10670588,0.03626046,-0.06262761,-0.0007122801,-0.074026726,0.027598213,0.016104724,0.02493082,-0.04947366,-0.024561629,-0.13019387,0.011153157,-0.025354799,0.08252916,0.02220772,0.066110365,-0.0031108693,0.010054926,-0.08286097,0.03375793,0.006879006,0.087212,-0.05613461,0.012606532,-0.047003027,0.040203825,0.008867052,-0.03818727,-0.022131346,0.07075485,0.0045463503,0.006395122,-0.03600235,-0.024372932,0.05871594,0.011004364,0.010956261,-0.003990812,-0.028523829,-0.10068243,0.059491333,-0.08829111,0.034715503,0.016234022,-0.0035468652,-0.0087172715,-0.0091949105,0.010569527,-0.028516445,0.027255671,-0.011594519,0.062302034,-0.03914135,-0.013883539,-0.054329455,0.010585692,-0.047517944,-0.03062399,-0.010216893,-0.006079679,0.014417409,-0.026792902,-0.08639975,-0.0027627202,0.04427353,0.033434186,0.0087049315,0.0065409765,-0.022629384,-0.009393644,0.031123878,0.015438294,0.014768956,0.054591414,-0.022879463,-0.030968152,0.03705938,0.07496441,0.026103467,-0.019026494,0.011645585,-0.070682436,-0.05793697,0.055110913,-0.069701634,-0.008567743,0.018210685,0.010462306,0.015938846,-0.043084733,0.012326798,0.043050025,-0.04000464,0.012723743,0.032398194,0.027039686,-0.04144978,0.035707735,-0.09087209,-0.018719353,0.025383342,0.005478878,0.03289178,0.035102002,-0.018685648,0.03598636,0.05721066,-0.06299319,-0.019933214,0.02106493,0.0008578321,0.0013476133,0.00086642546,0.036398195,-0.042123005,0.02225673,0.076021105,-0.0041176714,-0.022208696,0.00074469607,0.0034041835,-0.008054225,0.038454775,0.0013940443,-0.040103644,-0.035238728,-0.023436492,-0.0040156725,0.042988606,0.020655328,0.014403608,0.095298044,0.032797392,-0.057526182,-0.10672508,0.03462587,0.006592346,-0.049028408,-0.011648063,-0.02751014,0.04824763,0.015442367,-0.036773924,0.0038643254,-0.04498951,-0.008098502,-0.0013336765,-0.061702233,-2.0105845e-05,0.032829102,-0.005108275,-0.025870232,-0.045092024,-0.06263372,0.07288378,-0.022828093,0.014664006,0.107203454,0.10259358,-0.0068044756,-0.050262112,0.028753057,0.033844072,-0.016783582,0.006437135,0.110253006,-0.056578413,0.00087777834]	t	2026-11-08 23:05:51.695317	2026-11-08 23:05:51.695317
\.


--
-- Data for Name: webauthn_credentials; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.webauthn_credentials (id, user_id, credential_id, public_key, sign_count, device_type, created_at) FROM stdin;
\.


--
-- Name: attendance_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.attendance_id_seq', 1, true);


--
-- Name: biometric_face_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.biometric_face_id_seq', 1, false);


--
-- Name: classes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.classes_id_seq', 6, true);


--
-- Name: colleges_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.colleges_id_seq', 210, true);


--
-- Name: courses_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.courses_id_seq', 1, true);


--
-- Name: departments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.departments_id_seq', 60, true);


--
-- Name: duplicate_reports_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.duplicate_reports_id_seq', 1, false);


--
-- Name: enrollments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.enrollments_id_seq', 5, true);


--
-- Name: expired_code_reports_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.expired_code_reports_id_seq', 1, false);


--
-- Name: medical_leaves_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.medical_leaves_id_seq', 1, false);


--
-- Name: otps_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.otps_id_seq', 9, true);


--
-- Name: registrations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.registrations_id_seq', 2, true);


--
-- Name: sessions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.sessions_id_seq', 2, true);


--
-- Name: student_registrations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.student_registrations_id_seq', 1, false);


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.users_id_seq', 13, true);


--
-- Name: webauthn_credentials_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.webauthn_credentials_id_seq', 1, false);


--
-- Name: attendance attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_pkey PRIMARY KEY (id);


--
-- Name: attendance attendance_session_id_student_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_session_id_student_id_key UNIQUE (session_id, student_id);


--
-- Name: biometric_face biometric_face_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.biometric_face
    ADD CONSTRAINT biometric_face_pkey PRIMARY KEY (id);


--
-- Name: classes classes_faculty_id_course_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_faculty_id_course_code_key UNIQUE (faculty_id, course_code);


--
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (id);


--
-- Name: colleges colleges_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.colleges
    ADD CONSTRAINT colleges_name_key UNIQUE (name);


--
-- Name: colleges colleges_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.colleges
    ADD CONSTRAINT colleges_pkey PRIMARY KEY (id);


--
-- Name: courses courses_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_pkey PRIMARY KEY (id);


--
-- Name: departments departments_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_name_key UNIQUE (name);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);


--
-- Name: duplicate_reports duplicate_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.duplicate_reports
    ADD CONSTRAINT duplicate_reports_pkey PRIMARY KEY (id);


--
-- Name: enrollments enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_pkey PRIMARY KEY (id);


--
-- Name: enrollments enrollments_student_id_class_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_student_id_class_id_key UNIQUE (student_id, class_id);


--
-- Name: expired_code_reports expired_code_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expired_code_reports
    ADD CONSTRAINT expired_code_reports_pkey PRIMARY KEY (id);


--
-- Name: medical_leaves medical_leaves_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medical_leaves
    ADD CONSTRAINT medical_leaves_pkey PRIMARY KEY (id);


--
-- Name: otps otps_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.otps
    ADD CONSTRAINT otps_pkey PRIMARY KEY (id);


--
-- Name: otps otps_user_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.otps
    ADD CONSTRAINT otps_user_id_key UNIQUE (user_id);


--
-- Name: registrations registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.registrations
    ADD CONSTRAINT registrations_pkey PRIMARY KEY (id);


--
-- Name: registrations registrations_student_id_course_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.registrations
    ADD CONSTRAINT registrations_student_id_course_id_key UNIQUE (student_id, course_id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_session_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_session_code_key UNIQUE (session_code);


--
-- Name: student_registrations student_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_registrations
    ADD CONSTRAINT student_registrations_pkey PRIMARY KEY (id);


--
-- Name: student_registrations student_registrations_student_id_course_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_registrations
    ADD CONSTRAINT student_registrations_student_id_course_id_key UNIQUE (student_id, course_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: webauthn_credentials webauthn_credentials_credential_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_credential_id_key UNIQUE (credential_id);


--
-- Name: webauthn_credentials webauthn_credentials_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_pkey PRIMARY KEY (id);


--
-- Name: idx_attendance_course_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_attendance_course_id ON public.attendance USING btree (course_id);


--
-- Name: idx_attendance_session_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_attendance_session_id ON public.attendance USING btree (session_id);


--
-- Name: idx_attendance_student_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_attendance_student_id ON public.attendance USING btree (student_id);


--
-- Name: idx_biometric_face_user_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_biometric_face_user_id ON public.biometric_face USING btree (user_id);


--
-- Name: idx_courses_college_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_courses_college_id ON public.courses USING btree (college_id);


--
-- Name: idx_courses_department_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_courses_department_id ON public.courses USING btree (department_id);


--
-- Name: idx_courses_faculty_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_courses_faculty_id ON public.courses USING btree (faculty_id);


--
-- Name: idx_otps_user_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_otps_user_id ON public.otps USING btree (user_id);


--
-- Name: idx_registrations_course_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_registrations_course_id ON public.registrations USING btree (course_id);


--
-- Name: idx_registrations_status; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_registrations_status ON public.registrations USING btree (status);


--
-- Name: idx_registrations_student_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_registrations_student_id ON public.registrations USING btree (student_id);


--
-- Name: idx_sessions_course_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sessions_course_id ON public.sessions USING btree (course_id);


--
-- Name: idx_sessions_faculty_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sessions_faculty_id ON public.sessions USING btree (faculty_id);


--
-- Name: idx_sessions_is_active; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sessions_is_active ON public.sessions USING btree (is_active);


--
-- Name: idx_sessions_session_code; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sessions_session_code ON public.sessions USING btree (session_code);


--
-- Name: idx_users_college_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_users_college_id ON public.users USING btree (college_id);


--
-- Name: idx_users_department_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_users_department_id ON public.users USING btree (department_id);


--
-- Name: idx_users_email; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_users_email ON public.users USING btree (email);


--
-- Name: idx_users_embedding_cosine; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_users_embedding_cosine ON public.users USING ivfflat (embedding public.vector_cosine_ops) WITH (lists='100');


--
-- Name: idx_users_role; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_users_role ON public.users USING btree (role);


--
-- Name: idx_webauthn_user_id; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_webauthn_user_id ON public.webauthn_credentials USING btree (user_id);


--
-- Name: attendance attendance_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: attendance attendance_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions(id) ON DELETE CASCADE;


--
-- Name: attendance attendance_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: biometric_face biometric_face_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.biometric_face
    ADD CONSTRAINT biometric_face_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: classes classes_faculty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_faculty_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: courses courses_college_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_college_id_fkey FOREIGN KEY (college_id) REFERENCES public.colleges(id) ON DELETE SET NULL;


--
-- Name: courses courses_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;


--
-- Name: courses courses_faculty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_faculty_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: duplicate_reports duplicate_reports_reported_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.duplicate_reports
    ADD CONSTRAINT duplicate_reports_reported_by_fkey FOREIGN KEY (reported_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: duplicate_reports duplicate_reports_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.duplicate_reports
    ADD CONSTRAINT duplicate_reports_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions(id) ON DELETE CASCADE;


--
-- Name: enrollments enrollments_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: enrollments enrollments_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: expired_code_reports expired_code_reports_faculty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expired_code_reports
    ADD CONSTRAINT expired_code_reports_faculty_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: expired_code_reports expired_code_reports_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expired_code_reports
    ADD CONSTRAINT expired_code_reports_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions(id) ON DELETE CASCADE;


--
-- Name: expired_code_reports expired_code_reports_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.expired_code_reports
    ADD CONSTRAINT expired_code_reports_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: medical_leaves medical_leaves_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medical_leaves
    ADD CONSTRAINT medical_leaves_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: medical_leaves medical_leaves_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medical_leaves
    ADD CONSTRAINT medical_leaves_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: otps otps_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.otps
    ADD CONSTRAINT otps_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: registrations registrations_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.registrations
    ADD CONSTRAINT registrations_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: registrations registrations_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.registrations
    ADD CONSTRAINT registrations_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_course_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_faculty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_faculty_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: student_registrations student_registrations_faculty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_registrations
    ADD CONSTRAINT student_registrations_faculty_id_fkey FOREIGN KEY (faculty_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: student_registrations student_registrations_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_registrations
    ADD CONSTRAINT student_registrations_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: users users_college_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_college_id_fkey FOREIGN KEY (college_id) REFERENCES public.colleges(id) ON DELETE SET NULL;


--
-- Name: users users_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE SET NULL;


--
-- Name: webauthn_credentials webauthn_credentials_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.webauthn_credentials
    ADD CONSTRAINT webauthn_credentials_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 8vdbf2FXNrBakGwpoYvrXJv7f1gMgz28c0lQ3b7LOLdtupOkDSr9QFKnSlCSc2U

