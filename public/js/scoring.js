export const norm = s => (s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function score({players,answers={},votes={},cats,letter,uniq,shared}){
  const ids=Object.keys(players), res={}, gain=Object.fromEntries(ids.map(u=>[u,0]));
  cats.forEach((_,i)=>{
    const ok={};
    ids.forEach(u=>{
      const n=norm(answers[u]?.['c'+i]);
      const against=Object.keys(votes[u+'_'+i]||{}).filter(v=>v!==u).length;
      if(n.startsWith(letter.toLowerCase()) && n.length>1 && !(against>(ids.length-1)/2)) ok[u]=n;
    });
    ids.forEach(u=>{
      const p=!ok[u]?0:Object.values(ok).filter(x=>x===ok[u]).length>1?shared:uniq;
      gain[u]+=p; res[u+'_'+i]=p;
    });
  });
  return {gain,res};
}
