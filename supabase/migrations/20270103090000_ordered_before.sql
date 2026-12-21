-- Ordered before (app only): the dishes a guest keeps coming back for, at the top of a
-- restaurant's menu. Nothing new is stored: the guest's orders already hold the answer, and they
-- are kept as they always were.
--
-- get_my_orders has no restaurant filter, and a guest's own lines in a group's rounds are behind
-- the group functions, so the app cannot count them itself.

create function public.get_my_ordered_before(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_user(null);
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object('item_id', d.item_id, 'times', d.times, 'last_ordered_at', d.last_ordered_at)
      order by d.times desc, d.last_ordered_at desc, d.item_id
    )
    from (
      select l.item_id, count(distinct l.visit)::integer as times, max(l.ordered_at) as last_ordered_at
      from (
        -- The guest's own orders: each one is a visit.
        select i.item_id, o.id as visit, o.created_at as ordered_at
        from public.orders o
        join public.order_items i on i.order_id = o.id
        where o.user_id = v_user_id
          and o.group_id is null
          and o.restaurant_id = p_restaurant_id
          and o.status in ('accepted', 'preparing', 'ready', 'served')
          and i.item_id is not null
        union all
        -- What the guest chose in a group: only the lines they added, and all of a group's
        -- rounds are one visit.
        select i.item_id, o.group_id, o.created_at
        from public.guests g
        join private.group_members m on m.guest_id = g.id and m.restaurant_id = p_restaurant_id
        join public.order_items i on i.group_member_id = m.id
        join public.orders o on o.id = i.order_id
        where g.user_id = v_user_id
          and o.status in ('accepted', 'preparing', 'ready', 'served')
          and i.item_id is not null
      ) l
      group by l.item_id
      having count(distinct l.visit) >= 2
      order by times desc, last_ordered_at desc, l.item_id
      limit 10
    ) d
  ), '[]'::jsonb);
end;
$$;

comment on function public.get_my_ordered_before(uuid) is
  'The dishes the caller ordered on at least 2 visits to the restaurant (OrderedBefore): most visits first, then the latest, at most 10. A visit is an order the kitchen took (accepted to served), or a group''s rounds together, where only the lines the caller added count. Dishes no longer on the menu are left to the app to skip. Anonymous sessions too, like get_my_orders.';

revoke all on function public.get_my_ordered_before(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_my_ordered_before(uuid) to authenticated;
