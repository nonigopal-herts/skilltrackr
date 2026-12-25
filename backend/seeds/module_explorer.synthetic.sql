-- ST-001-02: synthetic educational catalogue, created specifically for this demo.
-- Execute using psql -1 -v ON_ERROR_STOP=1. No real university content.
SELECT pg_advisory_xact_lock(72810001);

CREATE TEMP TABLE st_module_fixture ON COMMIT DROP AS
SELECT * FROM jsonb_to_recordset($st_fixture$
[
  {
    "source_external_id": "st-demo-001",
    "module_code": "ST101",
    "title": "Relational Database Design and SQL",
    "difficulty": "beginner",
    "duration_minutes": 360,
    "skills": [
      "SQL",
      "PostgreSQL",
      "Database design"
    ],
    "learning_outcomes": [
      "Define primary and foreign keys",
      "Write joins and aggregate queries",
      "Use parameterised queries"
    ],
    "prerequisites": [],
    "description": "Design a relational database for learning records and query structured data. Explore entities, constraints, joins, transactions, and indexes.",
    "guide": "A training provider needs to track modules and enrolments. Learners design two connected tables with synthetic IDs, insert sample records, and use a join to report enrolments by module. They compare a parameterised query with string concatenation and explain why parameters are safer. The final exercise checks a uniqueness constraint, a failed foreign-key insert, and transaction rollback."
  },
  {
    "source_external_id": "st-demo-002",
    "module_code": "ST102",
    "title": "REST API Design and Integration",
    "difficulty": "intermediate",
    "duration_minutes": 480,
    "skills": [
      "REST APIs",
      "Node.js",
      "Express",
      "HTTP"
    ],
    "learning_outcomes": [
      "Design resource endpoints",
      "Validate incoming JSON",
      "Handle pagination and errors"
    ],
    "prerequisites": [
      "JavaScript basics"
    ],
    "description": "Build maintainable web application APIs, HTTP request handling, authentication boundaries, pagination and integration contracts.",
    "guide": "A developer connects a fictional learning catalogue to a client application. They design endpoints for listing courses and retrieving one course by identifier. They implement consistent error responses, validate required fields, and test an invalid request and a missing resource. A separate exercise simulates a paginated service response without contacting an external system."
  },
  {
    "source_external_id": "st-demo-003",
    "module_code": "ST103",
    "title": "Application Security and Access Control",
    "difficulty": "intermediate",
    "duration_minutes": 360,
    "skills": [
      "Authentication",
      "Authorisation",
      "API security"
    ],
    "learning_outcomes": [
      "Distinguish authentication and authorisation",
      "Enforce resource ownership",
      "Test access denial"
    ],
    "prerequisites": [
      "REST APIs"
    ],
    "description": "Explore secure web applications: identity, least privilege, input validation, secrets and resource-level access checks.",
    "guide": "Two simulated users own separate learning profiles. Learners implement a server-side ownership check and verify that changing an identifier does not reveal another user's profile. They identify unsafe file paths, protect credentials from logs, and write tests for unauthenticated and forbidden requests. The module emphasises clear rejection behaviour rather than relying on hidden interface controls."
  },
  {
    "source_external_id": "st-demo-004",
    "module_code": "ST104",
    "title": "Accessible Digital Learning Interfaces",
    "difficulty": "beginner",
    "duration_minutes": 300,
    "skills": [
      "Accessibility",
      "WCAG",
      "Keyboard navigation",
      "Inclusive design"
    ],
    "learning_outcomes": [
      "Implement keyboard navigation",
      "Label form controls",
      "Evaluate focus visibility"
    ],
    "prerequisites": [
      "HTML and CSS basics"
    ],
    "description": "Design inclusive educational interfaces with semantic HTML, readable contrast, visible focus, meaningful labels and accessible feedback.",
    "guide": "Learners inspect a synthetic course-search form. They navigate without a mouse, verify labels and error messages, and check whether the focus indicator remains visible. They improve a course card without changing its educational content. Automated checks supplement manual keyboard and screen reader review; passing an automated scan alone does not establish full accessibility."
  },
  {
    "source_external_id": "st-demo-005",
    "module_code": "ST105",
    "title": "Applied Machine Learning Fundamentals",
    "difficulty": "intermediate",
    "duration_minutes": 600,
    "skills": [
      "Python",
      "Machine Learning",
      "Model evaluation"
    ],
    "learning_outcomes": [
      "Separate training and test data",
      "Compare classification metrics",
      "Recognise overfitting"
    ],
    "prerequisites": [
      "Python basics",
      "Basic statistics"
    ],
    "description": "Introduce supervised classification, regression, model training, validation sets, and the trade-offs among common evaluation metrics.",
    "guide": "A fictional customer dataset contains features and a binary outcome. Learners split records into training and test sets, fit a baseline model, and calculate precision, recall and F1. They compare the result with a simple majority baseline. The assessment asks them to identify potential leakage and explain why predictive accuracy does not guarantee fair treatment or causal conclusions."
  },
  {
    "source_external_id": "st-demo-006",
    "module_code": "ST106",
    "title": "Semantic Search and Grounded AI",
    "difficulty": "intermediate",
    "duration_minutes": 480,
    "skills": [
      "Embeddings",
      "pgvector",
      "RAG",
      "Semantic search"
    ],
    "learning_outcomes": [
      "Explain embeddings and similarity",
      "Retrieve relevant document chunks",
      "Ground answers in cited evidence"
    ],
    "prerequisites": [
      "Python basics",
      "Database fundamentals"
    ],
    "description": "Study text embeddings, semantic retrieval, chunking, vector databases, retrieval-augmented generation and evidence-based answers.",
    "guide": "A synthetic educational archive contains module descriptions and learning guides. Learners turn text into embeddings, retrieve candidate chunks for a question and compare keyword retrieval with semantic retrieval. They inspect the cited passages before accepting an answer. When the catalogue lacks evidence, the assistant should state the limitation rather than invent a course or qualification."
  },
  {
    "source_external_id": "st-demo-007",
    "module_code": "ST107",
    "title": "Responsible AI in Education",
    "difficulty": "beginner",
    "duration_minutes": 240,
    "skills": [
      "Responsible AI",
      "Human oversight",
      "Academic integrity"
    ],
    "learning_outcomes": [
      "Identify limits of AI-generated guidance",
      "Plan human review",
      "Recognise fairness and privacy concerns"
    ],
    "prerequisites": [],
    "description": "Examine human-led educational AI, fairness, explainability, academic integrity, privacy and appropriate boundaries for automated recommendations.",
    "guide": "A fictional student receives a generated learning path. Learners check whether the guidance matches the student's stated goal and the approved module information. They annotate uncertainty, request evidence, and decide whether to approve, edit or reject the suggestion. The discussion distinguishes useful study support from automated high-stakes grading or unreviewed decisions about student ability."
  },
  {
    "source_external_id": "st-demo-008",
    "module_code": "ST108",
    "title": "Evaluating AI and Retrieval Systems",
    "difficulty": "intermediate",
    "duration_minutes": 420,
    "skills": [
      "AI evaluation",
      "Groundedness",
      "Citation accuracy",
      "Retrieval metrics"
    ],
    "learning_outcomes": [
      "Create repeatable evaluation cases",
      "Measure retrieval recall",
      "Check claims against sources"
    ],
    "prerequisites": [
      "Semantic search basics"
    ],
    "description": "Evaluate search and AI-generated responses using labelled examples, retrieval relevance, groundedness, citation validity, refusals and regression testing.",
    "guide": "A test set contains answerable questions, questions without supporting documents, and conflicting or untrusted passages. Learners record expected relevant sources before running the system. They calculate recall at a chosen cutoff and manually assess whether each answer is supported. They report failures separately from successes and keep the test dataset versioned to support regression comparisons."
  },
  {
    "source_external_id": "st-demo-009",
    "module_code": "ST109",
    "title": "Business Data Analysis with Python",
    "difficulty": "beginner",
    "duration_minutes": 480,
    "skills": [
      "Python",
      "Data analysis",
      "Data cleaning"
    ],
    "learning_outcomes": [
      "Clean missing values",
      "Group and summarise observations",
      "Communicate descriptive findings"
    ],
    "prerequisites": [],
    "description": "Use structured datasets to clean, explore and summarise business information with Python. Focus on descriptive statistics and reproducible analysis.",
    "guide": "Learners examine a fictional monthly sales dataset with missing entries and duplicated rows. They document cleaning choices, calculate summary statistics by product category, and identify data quality limitations. They create a reproducible analysis notebook and explain why a correlation between two variables is not enough to infer causation."
  },
  {
    "source_external_id": "st-demo-010",
    "module_code": "ST110",
    "title": "Business Analytics and Data Visualisation",
    "difficulty": "intermediate",
    "duration_minutes": 360,
    "skills": [
      "Data visualisation",
      "Business analytics",
      "Dashboard design"
    ],
    "learning_outcomes": [
      "Select appropriate visual encodings",
      "Interpret KPIs",
      "Design an accessible dashboard"
    ],
    "prerequisites": [
      "Basic statistics"
    ],
    "description": "Turn operational and commercial measures into clear decision-support charts, KPIs and accessible dashboard views.",
    "guide": "A fictional retailer compares monthly revenue, order counts and delivery times. Learners choose charts appropriate for change over time and categorical comparisons, label units, and avoid misleading axes. They test a dashboard at mobile width, ensure that colour is not the only indicator, and explain the limitations of aggregating data across groups."
  },
  {
    "source_external_id": "st-demo-011",
    "module_code": "ST111",
    "title": "Operations and Decision Modelling",
    "difficulty": "intermediate",
    "duration_minutes": 360,
    "skills": [
      "Operations management",
      "Optimisation",
      "Decision modelling"
    ],
    "learning_outcomes": [
      "Represent constraints",
      "Compare feasible scenarios",
      "Explain objective trade-offs"
    ],
    "prerequisites": [
      "Basic mathematics"
    ],
    "description": "Explore operational decision problems, resource allocation, capacity constraints, optimisation objectives and scenario analysis.",
    "guide": "A fictional service needs to allocate limited staff hours to tasks. Learners define decision variables, resource limits and an objective, then compare feasible schedules. They distinguish hard constraints from preferences and explain how changing the objective can lead to a different result. The exercise uses fabricated staffing data and does not recommend particular employment arrangements."
  },
  {
    "source_external_id": "st-demo-012",
    "module_code": "ST112",
    "title": "Data Governance and Privacy by Design",
    "difficulty": "beginner",
    "duration_minutes": 300,
    "skills": [
      "Data governance",
      "Privacy",
      "Data minimisation"
    ],
    "learning_outcomes": [
      "Map information flows",
      "Identify unnecessary data",
      "Propose access and retention controls"
    ],
    "prerequisites": [],
    "description": "Study responsible handling of educational and business information, data inventory, minimisation, retention, access control and accountability.",
    "guide": "Learners map a fictional application that accepts CVs and produces course recommendations. They identify sensitive fields that are unnecessary for the stated purpose, separate raw uploads from approved skill profiles, and propose retention and deletion mechanisms. They document open questions for institutional specialists. This is technical education, not legal advice or a claim of compliance."
  },
  {
    "source_external_id": "st-demo-013",
    "module_code": "ST113",
    "title": "Digital Marketing Analytics",
    "difficulty": "beginner",
    "duration_minutes": 300,
    "skills": [
      "Marketing analytics",
      "Segmentation",
      "Experiment design"
    ],
    "learning_outcomes": [
      "Define a measurable campaign goal",
      "Compare segment outcomes",
      "Describe experiment limitations"
    ],
    "prerequisites": [
      "Basic statistics"
    ],
    "description": "Explore how fictional campaigns can be evaluated using descriptive metrics, controlled comparisons and customer segmentation.",
    "guide": "Learners examine a fabricated campaign table with impressions, visits and conversions. They compute rates using appropriate denominators, compare two hypothetical messages, and discuss sampling variation and confounding. They avoid collecting unnecessary customer information and create a short report that distinguishes observed results from unverified causal claims."
  },
  {
    "source_external_id": "st-demo-014",
    "module_code": "ST114",
    "title": "Strategic Management and Innovation",
    "difficulty": "beginner",
    "duration_minutes": 360,
    "skills": [
      "Business strategy",
      "Innovation",
      "Decision-making"
    ],
    "learning_outcomes": [
      "Frame a strategic problem",
      "Compare alternative options",
      "Describe implementation risks"
    ],
    "prerequisites": [],
    "description": "Examine how organisations identify strategic challenges, prioritise opportunities and assess innovation decisions using evidence.",
    "guide": "A fictional business school considers a new learning support service. Learners identify stakeholder needs, compare building and buying alternatives, and assess affordability, maintainability and educational value. They draft a small pilot with explicit success criteria and a review point before expansion. The exercise focuses on transparent trade-offs and avoids assuming that new technology is always the best answer."
  },
  {
    "source_external_id": "st-demo-015",
    "module_code": "ST115",
    "title": "Learning Design and Educational Product Evaluation",
    "difficulty": "intermediate",
    "duration_minutes": 420,
    "skills": [
      "Learning outcomes",
      "User testing",
      "Educational evaluation"
    ],
    "learning_outcomes": [
      "Write measurable learning outcomes",
      "Design a pilot evaluation",
      "Separate usability from learning effectiveness"
    ],
    "prerequisites": [],
    "description": "Design purposeful learning experiences with appropriate educational outcomes, inclusive assessment activity and iterative product evaluation.",
    "guide": "Learners propose a fictional study-support application. They define learning success criteria, create task-based usability scenarios and distinguish ease of use from actual knowledge gain. They plan how staff and students could review the tool ethically in future, and use synthetic examples for the initial prototype. The final activity documents limitations and decisions about further evaluation."
  }
]
$st_fixture$::jsonb) AS f(
  source_external_id text, module_code text, title text, difficulty text,
  duration_minutes integer, skills text[], learning_outcomes text[],
  prerequisites text[], description text, guide text
);

INSERT INTO learning_modules (
  source_system, source_external_id, module_code, title, description,
  difficulty, learning_outcomes, skills, prerequisites, duration_minutes, language, is_published
)
SELECT 'synthetic', source_external_id, module_code, title, description,
  difficulty, learning_outcomes, skills, prerequisites, duration_minutes, 'en', true
FROM st_module_fixture
ON CONFLICT (source_system, source_external_id) DO UPDATE SET
  module_code = EXCLUDED.module_code,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  difficulty = EXCLUDED.difficulty,
  learning_outcomes = EXCLUDED.learning_outcomes,
  skills = EXCLUDED.skills,
  prerequisites = EXCLUDED.prerequisites,
  duration_minutes = EXCLUDED.duration_minutes,
  language = EXCLUDED.language,
  is_published = EXCLUDED.is_published,
  updated_at = now()
WHERE ROW(learning_modules.module_code, learning_modules.title, learning_modules.description,
          learning_modules.difficulty, learning_modules.learning_outcomes, learning_modules.skills,
          learning_modules.prerequisites, learning_modules.duration_minutes,
          learning_modules.language, learning_modules.is_published)
  IS DISTINCT FROM
      ROW(EXCLUDED.module_code, EXCLUDED.title, EXCLUDED.description,
          EXCLUDED.difficulty, EXCLUDED.learning_outcomes, EXCLUDED.skills,
          EXCLUDED.prerequisites, EXCLUDED.duration_minutes, EXCLUDED.language,
          EXCLUDED.is_published);

-- Canonical document text preserves the metadata and evidence needed by RAG.
CREATE TEMP TABLE st_document_fixture ON COMMIT DROP AS
SELECT m.id AS module_id, v.source_key, v.title, v.body_text
FROM st_module_fixture f
JOIN learning_modules m ON m.source_system = 'synthetic'
 AND m.source_external_id = f.source_external_id
CROSS JOIN LATERAL (
  VALUES
    ('overview', f.title || ' — Overview',
      f.description || E'\n\nLearning outcomes: ' || array_to_string(f.learning_outcomes, '; ')
      || E'\n\nSkills: ' || array_to_string(f.skills, ', ')
      || E'\n\nPrerequisites: ' || COALESCE(NULLIF(array_to_string(f.prerequisites, '; '), ''), 'None specified')
      || E'\n\nEstimated study time: ' || f.duration_minutes::text || ' minutes.'),
    ('learning-guide', f.title || ' — Learning guide', f.guide)
) AS v(source_key, title, body_text);

-- On fixture changes, retire the prior revision, preserving its citation identity.
UPDATE module_documents d SET is_current = false
FROM st_document_fixture f
WHERE d.module_id = f.module_id AND d.source_key = f.source_key AND d.is_current
  AND ROW(d.title, d.body_text, d.source_url) IS DISTINCT FROM ROW(f.title, f.body_text, NULL::text);

INSERT INTO module_documents (module_id, source_key, revision, title, body_text, source_url, is_current)
SELECT f.module_id, f.source_key,
  COALESCE((SELECT MAX(d.revision) FROM module_documents d
    WHERE d.module_id = f.module_id AND d.source_key = f.source_key), 0) + 1,
  f.title, f.body_text, NULL, TRUE
FROM st_document_fixture f
WHERE NOT EXISTS (SELECT 1 FROM module_documents d
  WHERE d.module_id = f.module_id AND d.source_key = f.source_key AND d.is_current);

SELECT COUNT(*) AS synthetic_modules FROM st_module_fixture;
SELECT COUNT(*) AS expected_source_documents FROM st_document_fixture;
