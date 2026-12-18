-- Corrige apenas a origem da auditoria; mantém validações, permissões e histórico.
do $migration$
declare
 definition text;
 old_value text := $$before_data,result,'comprar-enxoval'$$;
 new_value text := $$before_data,result,'portal'$$;
begin
 select pg_get_functiondef('private.linen_ready_purchase(uuid,text,jsonb)'::regprocedure) into definition;
 if position(new_value in definition)>0 and position(old_value in definition)=0 then return; end if;
 if (length(definition)-length(replace(definition,old_value,'')))/length(old_value)<>1 then
  raise exception 'A função de compras mudou. Revise a origem da auditoria antes de aplicar.';
 end if;
 execute replace(definition,old_value,new_value);
end;
$migration$;
