ALTER TABLE aipq.programmes ADD COLUMN grade_scales jsonb NOT NULL DEFAULT '[]';
ALTER TABLE aipq.transcript_subjects ADD COLUMN allowed_grades text[];

-- Batch 1 Results, checked against Certificate Summary. Only Pass was recorded.
-- Keep existing syllabuses, custom grading and archived programmes intact.
INSERT INTO aipq.programmes AS p (code, name, level, subjects, grades)
SELECT code, name, 'Certified', (
  SELECT jsonb_agg(jsonb_build_object('code', 'SUB' || position, 'name', subject, 'credits', NULL) ORDER BY position)
  FROM unnest(names) WITH ORDINALITY AS syllabus(subject, position)
), ARRAY['Pass']
FROM (VALUES
  ('CPSLS', 'Certified Practitioner in Shipping, Logistics and Supply Chain Management (CPSLS-USA)', ARRAY[
    'Shipping and International Trade Management',
    'Logistics and Transportation Management',
    'Supply Chain Planning and Management',
    'Procurement and Strategic Sourcing',
    'Supply Chain Technology, Risk and Sustainability'
  ]),
  ('CPIR', 'Certified Practitioner in Insurance and Risk Management (CPIR-USA)', ARRAY[
    'Fundamentals of Insurance and Risk Management',
    'Risk Identification, Assessment, and Mitigation',
    'Insurance Underwriting and Policy Management',
    'Claims Management and Loss Adjustment',
    'Enterprise Risk Management and Business Continuity',
    'Insurance Regulations, Compliance, and Corporate Governance'
  ]),
  ('CPQS', 'Certified Practitioner in Quantity Survey (CPQS-USA)', ARRAY[
    'Quantity Take-Off and Cost Estimation',
    'Construction Cost Planning and Control',
    'Procurement and Tender Management',
    'Contract Administration and Claims',
    'Project Financial Management'
  ]),
  ('CPOHS', 'Certified Practitioner in Occupational Health and Safety Management (CPOHS-USA)', ARRAY[
    'Fundamentals of Occupational Health and Safety',
    'Workplace Hazard Identification and Risk Assessment',
    'Accident Prevention and Incident Investigation',
    'Occupational Health, Safety Procedures, and Emergency Response',
    'Health and Safety Legislation and Regulatory Compliance',
    'Workplace Safety Audits and Continuous Improvement'
  ]),
  ('CPSM', 'Certified Practitioner in Sports Management (CPSM-USA)', ARRAY[
    'Sports Administration and Governance',
    'Sports Marketing and Sponsorship',
    'Sports Event and Facility Management',
    'Sports Finance and Business Management',
    'Athlete Development and Sports Performance Management'
  ])
) AS batch(code, name, names)
ON CONFLICT (code) DO UPDATE SET
  subjects = excluded.subjects,
  level = COALESCE(NULLIF(trim(p.level), ''), excluded.level),
  grades = CASE WHEN cardinality(p.grades) = 0 THEN excluded.grades ELSE p.grades END,
  updated_at = now()
WHERE p.deleted_at IS NULL AND p.subjects = '[]' AND lower(trim(p.name)) = lower(excluded.name);
