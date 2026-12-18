export const norm = s => (s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
// 2 points si unique, 1 si partagée, 0 si absente, mauvaise lettre ou refusée par l'hôte
export function score({players,answers={},rulings={},cats,letter,uniq,shared}){
  const ids=Object.keys(players), res={}, gain=Object.fromEntries(ids.map(u=>[u,0]));
  cats.forEach((_,i)=>{
    const ok={};
    ids.forEach(u=>{
      const n=norm(answers[u]?.['c'+i]);
      if(n.startsWith(letter.toLowerCase()) && n.length>1 && rulings[u+'_'+i]!=='no') ok[u]=n;
    });
    ids.forEach(u=>{
      const p=!ok[u]?0:Object.values(ok).filter(x=>x===ok[u]).length>1?shared:uniq;
      gain[u]+=p; res[u+'_'+i]=p;
    });
  });
  return {gain,res};
}
