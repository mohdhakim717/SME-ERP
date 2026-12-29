-- BinaCore ERP — PostgreSQL Production Schema (Malaysian SME Contractor)
-- Financial fields strictly use NUMERIC(15,2) to avoid floating-point rounding drift.

CREATE TABLE projects (
  id UUID PRIMARY KEY,
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  client VARCHAR(200) NOT NULL,
  location VARCHAR(200) NOT NULL,
  state VARCHAR(64) NOT NULL,
  cidb_grade VARCHAR(40),
  contract_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  retention_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'Active',
  site_manager VARCHAR(120),
  version INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sync_idempotency_keys (
  idempotency_key UUID PRIMARY KEY,
  entity VARCHAR(64) NOT NULL,
  action VARCHAR(16) NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  response_status INT NOT NULL
);

CREATE TABLE site_diaries (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  diary_date DATE NOT NULL,
  weather VARCHAR(32) NOT NULL,
  manpower_count INT NOT NULL DEFAULT 0,
  machinery TEXT,
  work_summary TEXT NOT NULL,
  issues TEXT,
  photo_urls JSONB NOT NULL DEFAULT '[]',
  recorded_by VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE purchase_requests (
  id UUID PRIMARY KEY,
  pr_number VARCHAR(32) UNIQUE NOT NULL,
  project_id UUID NOT NULL REFERENCES projects(id),
  item_description TEXT NOT NULL,
  category VARCHAR(48) NOT NULL,
  quantity NUMERIC(12,2) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  estimated_cost NUMERIC(15,2) NOT NULL,
  urgency VARCHAR(16) NOT NULL DEFAULT 'Normal',
  required_date DATE NOT NULL,
  requested_by VARCHAR(120) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE suppliers (
  id UUID PRIMARY KEY,
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(100),
  tin VARCHAR(32),
  ssm_no VARCHAR(32),
  contact_person VARCHAR(120),
  phone VARCHAR(40),
  email VARCHAR(160),
  payment_terms VARCHAR(32) DEFAULT '30 Days'
);

CREATE TABLE bq_items (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  item_code VARCHAR(32) NOT NULL,
  trade VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  unit VARCHAR(24) NOT NULL,
  contract_qty NUMERIC(15,3) NOT NULL,
  unit_rate NUMERIC(15,2) NOT NULL,
  completed_qty NUMERIC(15,3) NOT NULL DEFAULT 0,
  version INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE progress_claims (
  id UUID PRIMARY KEY,
  claim_no VARCHAR(32) NOT NULL,
  project_id UUID NOT NULL REFERENCES projects(id),
  period_end DATE NOT NULL,
  gross_work_done NUMERIC(15,2) NOT NULL,
  previous_certified NUMERIC(15,2) NOT NULL,
  this_claim_amount NUMERIC(15,2) NOT NULL,
  retention_deduction NUMERIC(15,2) NOT NULL,
  net_certified NUMERIC(15,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Submitted',
  notes TEXT
);

CREATE TABLE invoices (
  id UUID PRIMARY KEY,
  doc_type VARCHAR(24) NOT NULL,
  number VARCHAR(32) UNIQUE NOT NULL,
  project_id UUID REFERENCES projects(id),
  client_name VARCHAR(200) NOT NULL,
  client_tin VARCHAR(32),
  client_ssm VARCHAR(32),
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  lines JSONB NOT NULL,
  sst_rate NUMERIC(5,2) NOT NULL DEFAULT 8.00,
  subtotal NUMERIC(15,2) NOT NULL,
  sst_amount NUMERIC(15,2) NOT NULL,
  total_amount NUMERIC(15,2) NOT NULL,
  paid_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'Draft',
  myinvois_status VARCHAR(24) NOT NULL DEFAULT 'Not Submitted',
  myinvois_uuid VARCHAR(64),
  myinvois_submitted_at TIMESTAMPTZ
);

CREATE TABLE employees (
  id UUID PRIMARY KEY,
  emp_no VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  ic_no VARCHAR(20) NOT NULL,
  role VARCHAR(100) NOT NULL,
  department VARCHAR(64) NOT NULL,
  project_id UUID REFERENCES projects(id),
  basic_salary NUMERIC(15,2) NOT NULL,
  allowance NUMERIC(15,2) NOT NULL DEFAULT 0,
  epf_no VARCHAR(32),
  socso_no VARCHAR(32),
  tax_status VARCHAR(48),
  children INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'Active'
);

CREATE TABLE payroll_records (
  id UUID PRIMARY KEY,
  period CHAR(7) NOT NULL,
  employee_id UUID NOT NULL REFERENCES employees(id),
  basic_salary NUMERIC(15,2) NOT NULL,
  allowance NUMERIC(15,2) NOT NULL,
  overtime_pay NUMERIC(15,2) NOT NULL DEFAULT 0,
  gross_pay NUMERIC(15,2) NOT NULL,
  epf_employee NUMERIC(15,2) NOT NULL,
  epf_employer NUMERIC(15,2) NOT NULL,
  socso_employee NUMERIC(15,2) NOT NULL,
  socso_employer NUMERIC(15,2) NOT NULL,
  eis_employee NUMERIC(15,2) NOT NULL,
  eis_employer NUMERIC(15,2) NOT NULL,
  pcb_tax NUMERIC(15,2) NOT NULL,
  net_pay NUMERIC(15,2) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Draft'
);
