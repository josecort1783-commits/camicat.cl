// Read-only plan generator for the three photographed assortments. No service calls.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export const photographedAssortments=[
 {id:'taller-argollas-boton-claro-surtidos',image:'assets/taller/pieza-92.webp',model:'Argollas con botón claro',colors:[
  ['verde-oscuro','Verde oscuro'],['morado','Morado'],['fucsia','Fucsia'],['turquesa','Turquesa']]},
 {id:'taller-semicirculos-cuentas-surtidos',image:'assets/taller/pieza-57.webp',model:'Aros semicirculares de cuentas',colors:[
  ['naranjo-con-morado-oscuro','Naranjo con morado oscuro'],['ambar-con-cafe','Ámbar con café'],['verde-con-azul','Verde con azul']]},
 {id:'taller-flores-cuentas-surtidas',image:'assets/taller/pieza-58.webp',model:'Aros flor de cuentas',colors:[
  ['transparente-centro-azul-oscuro','Transparente con centro azul oscuro'],['verde-centro-fucsia','Verde con centro fucsia'],['multicolor','Multicolor']]}
];
export function expandPhotographedAssortments(products){
 if(!Array.isArray(products)||products.some(p=>!p||typeof p.id!=='string')||new Set(products.map(p=>p.id)).size!==products.length)throw Error('Expected uniquely identified catalog records');
 const byId=new Map(products.map(p=>[p.id,p])),draft=new Map();
 for(const family of photographedAssortments){
  const original=byId.get(family.id);
  if(!original||original.category!=='Aros'||original.price!==0||original.image!==family.image)throw Error('Missing or changed assortment: '+family.id);
  const named=family.colors.map(([slug,color])=>({id:family.id+'-'+slug,color}));
  const exists=named.filter(({id})=>byId.has(id));
  if(exists.length){
   if(exists.length!==named.length||original.visible!==false||named.some(({id,color})=>byId.get(id).groupName!==family.model||byId.get(id).colorName!==color))throw Error('Unexpected partial or conflicting assortment: '+family.id);
   // Already applied. Do not overwrite subsequent owner edits to images, stock, or pricing.
   continue;
  }
  if(original.visible!==true||original.available!==true||original.groupName||original.colorName)throw Error('Unexpected original assortment state: '+family.id);
  const archived={...original,visible:false};
  const variants=named.map(({id,color})=>({...original,id,name:family.model+' · '+color,
   groupName:family.model,colorName:color,description:'La foto muestra los tonos juntos. Camicat confirma el color y su disponibilidad antes de pagar.',
   price:0,stock:null,available:true,visible:true,featured:false}));
  draft.set(family.id,[archived,...variants]);
 }
 if(products.length+[...draft.values()].reduce((n,items)=>n+items.length-1,0)>300)throw Error('Catalog would exceed its supported size');
 return products.flatMap(p=>draft.get(p.id)??[p]);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const products=JSON.parse(readFileSync(process.argv[2]??0,'utf8'));
 process.stdout.write(JSON.stringify(expandPhotographedAssortments(products),null,2)+'\n');
}
