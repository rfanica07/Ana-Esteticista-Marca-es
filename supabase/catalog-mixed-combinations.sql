insert into public.services(id,category,name,minutes,price) values
 ('combo-verniz-pedicure','Combinações','Verniz de gel (mãos) + pedicure',90,36.00),
 ('combo-verniz-pedicure-buco-sobrancelhas','Combinações','Verniz de gel (mãos) + pedicure + buço e sobrancelhas',120,43.50),
 ('combo-verniz-buco-sobrancelhas','Combinações','Verniz de gel (mãos) + buço e sobrancelhas',60,23.50),
 ('combo-pedicure-buco-sobrancelhas','Combinações','Pedicure + buço e sobrancelhas',60,27.50)
on conflict(id) do update set category=excluded.category,name=excluded.name,minutes=excluded.minutes,price=excluded.price;
