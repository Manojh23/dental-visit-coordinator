-- Fictional fixtures. Remap patient/member UUIDs to your own Supabase Auth users for hosted use.
insert into public.clinic_members values('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','coordinator');
insert into public.visits(id,clinic_id,patient_id,alias,visit_kind,required_role,duration_min,preferred_from,preferred_to,forms_complete,insurance_verified,contact_confirmed) values
('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Alex R.','Routine cleaning','hygienist',45,'2027-02-01T08:00:00Z','2027-02-05T18:00:00Z',false,false,true),
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','Sam K.','Follow-up visit','dentist',30,'2027-02-01T08:00:00Z','2027-02-05T18:00:00Z',true,true,false),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','Jordan T.','Routine cleaning','hygienist',45,'2027-02-01T08:00:00Z','2027-02-05T18:00:00Z',true,true,true);
insert into public.slots(id,clinic_id,starts_at,duration_min,provider_role,chair) values
('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','2027-02-02T10:00:00Z',60,'hygienist','Chair 1'),
('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','2027-02-02T11:00:00Z',30,'dentist','Chair 2'),
('30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','2027-02-03T14:00:00Z',45,'hygienist','Chair 1');
