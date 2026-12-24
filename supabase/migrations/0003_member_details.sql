-- People who join from the COOK_EMAIL list have no known age or allergies until the cook fills them in.
alter table kitchen.members add column needs_details boolean not null default false;

-- True when an address outside the family was emailed to say so. Those emails are limited.
alter table kitchen.login_codes add column told boolean not null default false;
