// Only names with a clear shared purpose are grouped across equipment.
const cfFamilies = new Map([
 ['relave', 'Relave'], ['relave hospitala', 'Relave'],
 ['cirurgico', 'Cirúrgico'], ['cirurgico leve', 'Cirúrgico'],
 ['cobertor', 'Cobertores'], ['cob branco', 'Cobertores'],
 ['cobert gro', 'Cobertores'], ['cobertor geral', 'Cobertores'],
 ['ht toalha', 'Toalhas de hotel'], ['toalha hotel', 'Toalhas de hotel'],
 ['ht lencol', 'Lençóis de hotel'], ['lencol hotel', 'Lençóis de hotel'],
 ['lc pesado', 'Lençóis pesados'], ['lencol pesado', 'Lençóis pesados'],
 ['piso', 'Piso'],
 ['degoma cor', 'Desengoma'], ['deg lencol', 'Desengoma'], ['desengoma', 'Desengoma'],
]);

function cfPairRecipes(model, query) {
 const normalize = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const families = new Map();
 for (const [key, recipes] of Object.entries(model)) {
  for (const recipe of recipes) {
   const name = recipe.name.replace(/^\d+\s*·\s*/, '');
   const label = cfFamilies.get(normalize(name));
   const id = label ?? recipe.id;
   if (!families.has(id)) families.set(id, {label, tunnel:[], extractor:[]});
   families.get(id)[key].push(recipe);
  }
 }
 const recipes = family => [...family.tunnel,...family.extractor];
 const first = family => Math.min(...recipes(family).map(recipe=>recipe.rank));
 const matches = recipe => normalize(recipe.name+' '+recipe.products.map(product=>product.name).join(' ')).includes(query);
 return [...families.values()]
  .filter(family => !query || recipes(family).some(matches))
  .sort((a,b) => first(a)-first(b));
}
