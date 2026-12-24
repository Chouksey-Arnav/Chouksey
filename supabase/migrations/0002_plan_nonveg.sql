-- Remembers when the cook left meat out of a plan, so changing one meal later doesn't bring it back.
alter table kitchen.plans add column nonveg boolean not null default true;
