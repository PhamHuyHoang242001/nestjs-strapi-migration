-- PostgreSQL database dump
\restrict fuqNja1fxFlnwRdCewFPQwnhBFJqXGpKj7AFeLAc0coSxg9Av2beuNb3n1p6zUD
-- Name: data_hub_data_service_histories; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_histories (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    is_deleted boolean DEFAULT false,
    data_service_id integer NOT NULL,
    data_service_version_id integer,
    version_no integer,
    action character varying(50) NOT NULL,
    change_note text,
    changes jsonb,
    changed_by integer NOT NULL,
    CONSTRAINT ck_data_hub_data_service_histories_action CHECK (((action)::text = ANY ((ARRAY['CREATE'::character varying, 'UPDATE'::character varying, 'STATUS'::character varying])::text[])))
);
-- Name: data_hub_data_service_histories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_histories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_histories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_histories_id_seq OWNED BY public.data_hub_data_service_histories.id;
-- Name: data_hub_data_service_version_api_specs; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_version_api_specs (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    is_deleted boolean DEFAULT false,
    data_service_version_id integer NOT NULL,
    method character varying(50) NOT NULL,
    endpoint_path character varying(1000) NOT NULL,
    auth_type character varying(50) NOT NULL,
    peak_tps character varying(255),
    update_frequency character varying(50) NOT NULL,
    sync_mode character varying(50) NOT NULL,
    timeout character varying(100),
    sample_request jsonb,
    sample_response jsonb,
    domain_id integer NOT NULL,
    encryption character varying(50) DEFAULT 'NONE'::character varying NOT NULL,
    CONSTRAINT ck_data_hub_data_service_version_api_specs_auth_type CHECK (((auth_type)::text = ANY ((ARRAY['X_SECRET_KEY'::character varying, 'X_IBM_CLIENT_ID'::character varying, 'X_IBM_CLIENT_SECRET'::character varying, 'CLIENT_ID'::character varying, 'BEARER_TOKEN'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_api_specs_encryption CHECK (((encryption)::text = ANY ((ARRAY['HYBRID'::character varying, 'NONE'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_api_specs_method CHECK (((method)::text = ANY ((ARRAY['GET'::character varying, 'POST'::character varying, 'PUT'::character varying, 'PATCH'::character varying, 'DELETE'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_api_specs_sync_mode CHECK (((sync_mode)::text = ANY ((ARRAY['SYNC'::character varying, 'ASYNC'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_api_specs_update_frequency CHECK (((update_frequency)::text = ANY ((ARRAY['REALTIME'::character varying, 'NEAR_REALTIME'::character varying, 'DAILY_D1'::character varying, 'ADHOC'::character varying])::text[])))
);
-- Name: data_hub_data_service_version_api_specs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_version_api_specs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_version_api_specs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_version_api_specs_id_seq OWNED BY public.data_hub_data_service_version_api_specs.id;
-- Name: data_hub_data_service_version_consumers; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_version_consumers (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    data_service_version_id integer NOT NULL,
    consumer_id integer NOT NULL
);
-- Name: data_hub_data_service_version_consumers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_version_consumers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_version_consumers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_version_consumers_id_seq OWNED BY public.data_hub_data_service_version_consumers.id;
-- Name: data_hub_data_service_version_physical_terms; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_version_physical_terms (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    data_service_version_id integer NOT NULL,
    physical_term_id integer NOT NULL
);
-- Name: data_hub_data_service_version_physical_terms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_version_physical_terms_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_version_physical_terms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_version_physical_terms_id_seq OWNED BY public.data_hub_data_service_version_physical_terms.id;
-- Name: data_hub_data_service_version_requesters; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_version_requesters (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    data_service_version_id integer NOT NULL,
    user_id integer NOT NULL
);
-- Name: data_hub_data_service_version_requesters_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_version_requesters_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_version_requesters_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_version_requesters_id_seq OWNED BY public.data_hub_data_service_version_requesters.id;
-- Name: data_hub_data_service_version_service_owners; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_version_service_owners (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    data_service_version_id integer NOT NULL,
    user_id integer NOT NULL
);
-- Name: data_hub_data_service_version_service_owners_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_version_service_owners_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_version_service_owners_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_version_service_owners_id_seq OWNED BY public.data_hub_data_service_version_service_owners.id;
-- Name: data_hub_data_service_version_sftp_specs; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_version_sftp_specs (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    is_deleted boolean DEFAULT false,
    data_service_version_id integer NOT NULL,
    folder_path character varying(1000),
    file_name_pattern character varying(500),
    file_format character varying(50) NOT NULL,
    export_frequency character varying(50) NOT NULL,
    max_file_size character varying(255),
    encryption character varying(50) NOT NULL,
    flow_direction character varying(50),
    CONSTRAINT ck_data_hub_data_service_version_sftp_specs_encryption CHECK (((encryption)::text = ANY ((ARRAY['HYBRID'::character varying, 'NONE'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_sftp_specs_export_frequency CHECK (((export_frequency)::text = ANY ((ARRAY['DAILY_0200'::character varying, 'HOURLY'::character varying, 'W_1'::character varying, 'M_1'::character varying, 'ADHOC'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_sftp_specs_file_format CHECK (((file_format)::text = ANY ((ARRAY['CSV'::character varying, 'CSV_PIPE'::character varying, 'PARQUET'::character varying, 'XLSX'::character varying, 'JSON'::character varying, 'GZIP'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_service_version_sftp_specs_flow_direction CHECK (((flow_direction)::text = ANY ((ARRAY['PUSH'::character varying, 'PULL'::character varying])::text[])))
);
-- Name: data_hub_data_service_version_sftp_specs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_version_sftp_specs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_version_sftp_specs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_version_sftp_specs_id_seq OWNED BY public.data_hub_data_service_version_sftp_specs.id;
-- Name: data_hub_data_service_versions; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_service_versions (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    is_deleted boolean DEFAULT false,
    data_service_id integer NOT NULL,
    version_no integer NOT NULL,
    old_version integer,
    state character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    name character varying(255) NOT NULL,
    short_description character varying(1000) NOT NULL,
    purpose character varying(2000),
    request_unit_id integer NOT NULL,
    division_id integer NOT NULL,
    department_id integer NOT NULL,
    usage_guide_html text DEFAULT ''::text NOT NULL,
    changelog_note text,
    submitted_by integer NOT NULL,
    reviewed_by integer,
    reviewed_at timestamp without time zone,
    reject_reason text,
    service_ops character varying(2000),
    it_support jsonb,
    CONSTRAINT ck_data_hub_data_service_versions_state CHECK (((state)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);
-- Name: data_hub_data_service_versions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_service_versions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_service_versions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_service_versions_id_seq OWNED BY public.data_hub_data_service_versions.id;
-- Name: data_hub_data_services; Type: TABLE; Schema: public; Owner: -
CREATE TABLE public.data_hub_data_services (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    deleted_at timestamp without time zone,
    is_deleted boolean DEFAULT false,
    service_code character varying(100) NOT NULL,
    service_type character varying(50) NOT NULL,
    status character varying(50) DEFAULT 'active'::character varying NOT NULL,
    active_version_id integer,
    created_by integer NOT NULL,
    updated_by integer,
    CONSTRAINT ck_data_hub_data_services_service_type CHECK (((service_type)::text = ANY ((ARRAY['API'::character varying, 'SFTP'::character varying])::text[]))),
    CONSTRAINT ck_data_hub_data_services_status CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'inactive'::character varying])::text[])))
);
-- Name: data_hub_data_services_id_seq; Type: SEQUENCE; Schema: public; Owner: -
CREATE SEQUENCE public.data_hub_data_services_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
-- Name: data_hub_data_services_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
ALTER SEQUENCE public.data_hub_data_services_id_seq OWNED BY public.data_hub_data_services.id;
-- Name: data_hub_data_service_histories id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_histories ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_histories_id_seq'::regclass);
-- Name: data_hub_data_service_version_api_specs id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_api_specs ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_version_api_specs_id_seq'::regclass);
-- Name: data_hub_data_service_version_consumers id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_consumers ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_version_consumers_id_seq'::regclass);
-- Name: data_hub_data_service_version_physical_terms id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_physical_terms ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_version_physical_terms_id_seq'::regclass);
-- Name: data_hub_data_service_version_requesters id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_requesters ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_version_requesters_id_seq'::regclass);
-- Name: data_hub_data_service_version_service_owners id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_service_owners ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_version_service_owners_id_seq'::regclass);
-- Name: data_hub_data_service_version_sftp_specs id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_sftp_specs ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_version_sftp_specs_id_seq'::regclass);
-- Name: data_hub_data_service_versions id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_versions ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_service_versions_id_seq'::regclass);
-- Name: data_hub_data_services id; Type: DEFAULT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_services ALTER COLUMN id SET DEFAULT nextval('public.data_hub_data_services_id_seq'::regclass);
-- Name: data_hub_data_service_histories data_hub_data_service_histories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_histories
    ADD CONSTRAINT data_hub_data_service_histories_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_api_specs data_hub_data_service_version_api_specs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_api_specs
    ADD CONSTRAINT data_hub_data_service_version_api_specs_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_consumers data_hub_data_service_version_consumers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_consumers
    ADD CONSTRAINT data_hub_data_service_version_consumers_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_physical_terms data_hub_data_service_version_physical_terms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_physical_terms
    ADD CONSTRAINT data_hub_data_service_version_physical_terms_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_requesters data_hub_data_service_version_requesters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_requesters
    ADD CONSTRAINT data_hub_data_service_version_requesters_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_service_owners data_hub_data_service_version_service_owners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_service_owners
    ADD CONSTRAINT data_hub_data_service_version_service_owners_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_sftp_specs data_hub_data_service_version_sftp_specs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_sftp_specs
    ADD CONSTRAINT data_hub_data_service_version_sftp_specs_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_versions data_hub_data_service_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_versions
    ADD CONSTRAINT data_hub_data_service_versions_pkey PRIMARY KEY (id);
-- Name: data_hub_data_services data_hub_data_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_services
    ADD CONSTRAINT data_hub_data_services_pkey PRIMARY KEY (id);
-- Name: data_hub_data_service_version_consumers uq_data_hub_data_service_version_consumers_pair; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_consumers
    ADD CONSTRAINT uq_data_hub_data_service_version_consumers_pair UNIQUE (data_service_version_id, consumer_id);
-- Name: data_hub_data_service_version_physical_terms uq_data_hub_data_service_version_physical_terms_pair; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_physical_terms
    ADD CONSTRAINT uq_data_hub_data_service_version_physical_terms_pair UNIQUE (data_service_version_id, physical_term_id);
-- Name: data_hub_data_service_version_requesters uq_data_hub_data_service_version_requesters_pair; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_requesters
    ADD CONSTRAINT uq_data_hub_data_service_version_requesters_pair UNIQUE (data_service_version_id, user_id);
-- Name: data_hub_data_service_version_service_owners uq_data_hub_data_service_version_service_owners_pair; Type: CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_service_owners
    ADD CONSTRAINT uq_data_hub_data_service_version_service_owners_pair UNIQUE (data_service_version_id, user_id);
-- Name: uq_data_hub_data_services_code_live; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX uq_data_hub_data_services_code_live ON public.data_hub_data_services USING btree (service_code) WHERE ((deleted_at IS NULL) AND (is_deleted IS NOT TRUE));
-- Name: uq_data_hub_ds_version_api_specs_version_live; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX uq_data_hub_ds_version_api_specs_version_live ON public.data_hub_data_service_version_api_specs USING btree (data_service_version_id) WHERE ((deleted_at IS NULL) AND (is_deleted IS NOT TRUE));
-- Name: uq_data_hub_ds_version_sftp_specs_version_live; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX uq_data_hub_ds_version_sftp_specs_version_live ON public.data_hub_data_service_version_sftp_specs USING btree (data_service_version_id) WHERE ((deleted_at IS NULL) AND (is_deleted IS NOT TRUE));
-- Name: uq_data_hub_ds_versions_approved_version_no; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX uq_data_hub_ds_versions_approved_version_no ON public.data_hub_data_service_versions USING btree (data_service_id, version_no) WHERE (((state)::text = 'approved'::text) AND (deleted_at IS NULL) AND (is_deleted IS NOT TRUE));
-- Name: uq_data_hub_ds_versions_one_pending; Type: INDEX; Schema: public; Owner: -
CREATE UNIQUE INDEX uq_data_hub_ds_versions_one_pending ON public.data_hub_data_service_versions USING btree (data_service_id) WHERE (((state)::text = 'pending'::text) AND (deleted_at IS NULL) AND (is_deleted IS NOT TRUE));
-- Name: data_hub_data_service_histories data_hub_data_service_histories_data_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_histories
    ADD CONSTRAINT data_hub_data_service_histories_data_service_id_fkey FOREIGN KEY (data_service_id) REFERENCES public.data_hub_data_services(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_histories data_hub_data_service_histories_data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_histories
    ADD CONSTRAINT data_hub_data_service_histories_data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_version_api_specs data_hub_data_service_version_api__data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_api_specs
    ADD CONSTRAINT data_hub_data_service_version_api__data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE CASCADE;
-- Name: data_hub_data_service_version_api_specs data_hub_data_service_version_api_specs_domain_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_api_specs
    ADD CONSTRAINT data_hub_data_service_version_api_specs_domain_id_fkey FOREIGN KEY (domain_id) REFERENCES public.integration_domain_configs(id);
-- Name: data_hub_data_service_version_consumers data_hub_data_service_version_cons_data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_consumers
    ADD CONSTRAINT data_hub_data_service_version_cons_data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE CASCADE;
-- Name: data_hub_data_service_version_consumers data_hub_data_service_version_consumers_consumer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_consumers
    ADD CONSTRAINT data_hub_data_service_version_consumers_consumer_id_fkey FOREIGN KEY (consumer_id) REFERENCES public.data_hub_consumers(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_version_physical_terms data_hub_data_service_version_phys_data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_physical_terms
    ADD CONSTRAINT data_hub_data_service_version_phys_data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE CASCADE;
-- Name: data_hub_data_service_version_physical_terms data_hub_data_service_version_physical_te_physical_term_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_physical_terms
    ADD CONSTRAINT data_hub_data_service_version_physical_te_physical_term_id_fkey FOREIGN KEY (physical_term_id) REFERENCES public.data_hub_physical_terms(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_version_requesters data_hub_data_service_version_requ_data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_requesters
    ADD CONSTRAINT data_hub_data_service_version_requ_data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE CASCADE;
-- Name: data_hub_data_service_version_service_owners data_hub_data_service_version_serv_data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_service_owners
    ADD CONSTRAINT data_hub_data_service_version_serv_data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE CASCADE;
-- Name: data_hub_data_service_version_sftp_specs data_hub_data_service_version_sftp_data_service_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_version_sftp_specs
    ADD CONSTRAINT data_hub_data_service_version_sftp_data_service_version_id_fkey FOREIGN KEY (data_service_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE CASCADE;
-- Name: data_hub_data_service_versions data_hub_data_service_versions_data_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_versions
    ADD CONSTRAINT data_hub_data_service_versions_data_service_id_fkey FOREIGN KEY (data_service_id) REFERENCES public.data_hub_data_services(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_versions data_hub_data_service_versions_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_versions
    ADD CONSTRAINT data_hub_data_service_versions_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.data_hub_departments(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_versions data_hub_data_service_versions_division_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_versions
    ADD CONSTRAINT data_hub_data_service_versions_division_id_fkey FOREIGN KEY (division_id) REFERENCES public.data_hub_divisions(id) ON DELETE RESTRICT;
-- Name: data_hub_data_service_versions data_hub_data_service_versions_request_unit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_service_versions
    ADD CONSTRAINT data_hub_data_service_versions_request_unit_id_fkey FOREIGN KEY (request_unit_id) REFERENCES public.data_hub_request_units(id) ON DELETE RESTRICT;
-- Name: data_hub_data_services fk_data_hub_data_services_active_version; Type: FK CONSTRAINT; Schema: public; Owner: -
ALTER TABLE ONLY public.data_hub_data_services
    ADD CONSTRAINT fk_data_hub_data_services_active_version FOREIGN KEY (active_version_id) REFERENCES public.data_hub_data_service_versions(id) ON DELETE SET NULL;
-- PostgreSQL database dump complete
\unrestrict fuqNja1fxFlnwRdCewFPQwnhBFJqXGpKj7AFeLAc0coSxg9Av2beuNb3n1p6zUD
