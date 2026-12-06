create or replace function public.enforce_sale_identity_document_page_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
    v_existing_count integer;
begin
    if new.sale_id is null
       or new.document_type not in ('owner_id', 'commercial_register')
       or coalesce(new.archive_status, 'ACTIVE') <> 'ACTIVE'
       or coalesce(new.status, 'available') = 'missing' then
        return new;
    end if;

    if tg_op = 'UPDATE'
       and new.sale_id is not distinct from old.sale_id
       and new.company_id is not distinct from old.company_id
       and new.document_type is not distinct from old.document_type
       and new.archive_status is not distinct from old.archive_status
       and new.status is not distinct from old.status then
        return new;
    end if;

    perform 1
    from public.sales
    where id = new.sale_id
      and company_id = new.company_id
    for update;

    if not found then
        raise exception 'Verkaufsakte für das Dokument wurde nicht gefunden.'
            using errcode = '23503';
    end if;

    select count(*)
    into v_existing_count
    from public.documents d
    where d.company_id = new.company_id
      and d.sale_id = new.sale_id
      and d.document_type = new.document_type
      and coalesce(d.status, 'available') <> 'missing'
      and coalesce(d.archive_status, 'ACTIVE') = 'ACTIVE'
      and d.id <> new.id;

    if v_existing_count >= 4 then
        raise exception 'Für diesen Dokumenttyp sind maximal vier Seiten erlaubt.'
            using errcode = '23514',
                  constraint = 'documents_sale_identity_document_page_limit';
    end if;

    return new;
end;
$function$;

drop trigger if exists documents_sale_identity_document_page_limit
    on public.documents;

create trigger documents_sale_identity_document_page_limit
before insert or update of company_id, sale_id, document_type, archive_status, status
on public.documents
for each row
execute function public.enforce_sale_identity_document_page_limit();
