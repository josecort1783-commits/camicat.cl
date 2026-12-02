// Procedural concept jewelry. No catalogue or sales data.
export function createJewelryModels(T){
  const gold=new T.MeshStandardMaterial({color:0xd9ab4c,metalness:1,roughness:.28}),jade=new T.MeshPhysicalMaterial({color:0x267851,metalness:.12,roughness:.18,clearcoat:1,clearcoatRoughness:.12}),jadeLight=new T.MeshPhysicalMaterial({color:0x73a575,metalness:.08,roughness:.2,clearcoat:1}),gem=new T.MeshPhysicalMaterial({color:0x258653,metalness:.12,roughness:.15,clearcoat:1,flatShading:true});
  function ball(group,x,y,z,r,mat=gold){const m=new T.Mesh(new T.SphereGeometry(r,20,12),mat);m.position.set(x,y,z);group.add(m);return m;}
  function tube(group,points,r=.025,mat=gold,closed=false){const curve=new T.CatmullRomCurve3(points,closed);const m=new T.Mesh(new T.TubeGeometry(curve,Math.min(80,Math.max(36,points.length)),r,8,closed),mat);group.add(m);return m;}
  function oval(group,x,y,z,rx,ry,r=.025,tilt=0){const points=[];for(let i=0;i<56;i++){const a=i/56*Math.PI*2;points.push(new T.Vector3(x+Math.cos(a)*rx,y+Math.sin(a)*ry,z+Math.sin(a)*tilt));}return tube(group,points,r,gold,true);}
  function flower(scale=1){const group=new T.Group();for(let i=0;i<8;i++){const angle=i*Math.PI/4;for(let layer=0;layer<2;layer++){const pts=[];for(let j=0;j<48;j++){const a=j/48*Math.PI*2;const xx=Math.sin(a)*(.17-layer*.04),yy=.42+Math.cos(a)*(.4-layer*.06);pts.push(new T.Vector3(xx*Math.cos(angle)-yy*Math.sin(angle),xx*Math.sin(angle)+yy*Math.cos(angle),Math.sin(a)*.1+layer*.06));}tube(group,pts,.017,gold,true);}}const center=new T.Mesh(new T.IcosahedronGeometry(.14,1),gem);center.position.z=.1;group.add(center);oval(group,0,0,0,.19,.19,.025);group.scale.setScalar(scale);return group;}
  function make(name){const group=new T.Group();if(name==='earrings'){for(const x of [-1.03,1.03]){const e=new T.Group();e.position.set(x,-.25,0);e.add(flower(1.1));oval(e,0,1.02,0,.085,.13,.022);const pts=[new T.Vector3(0,1.12,0),new T.Vector3(.03,1.43,0),new T.Vector3(.05,1.65,-.06),new T.Vector3(-.04,1.72,-.22),new T.Vector3(-.12,1.55,-.35),new T.Vector3(-.09,1.3,-.4)];tube(e,pts,.024);ball(e,0,1.12,.01,.052);e.rotation.y=x<0?-.12:.16;group.add(e);}}
   if(name==='necklace'){const count=70;for(let i=0;i<count;i++){const a=i/count*Math.PI*2;const link=new T.Group();const x=Math.cos(a)*1.52,y=.6+Math.sin(a)*1.05,z=Math.cos(a)*.15;oval(link,0,0,0,.069,.105,.018,i%2?.075:0);link.rotation.z=a;link.position.set(x,y,z);group.add(link);}oval(group,0,-.56,0,.1,.17,.03);const shape=new T.Shape();shape.moveTo(0,.48);shape.bezierCurveTo(-.16,.22,-.55,-.11,-.46,-.43);shape.bezierCurveTo(-.35,-.85,.35,-.85,.46,-.43);shape.bezierCurveTo(.55,-.11,.16,.22,0,.48);const outline=shape.getSpacedPoints(20),vertices=[];for(let i=0;i<outline.length-1;i++){const a=outline[i],b=outline[i+1];vertices.push(0,-.23,.27,a.x,a.y,.02,b.x,b.y,.02);vertices.push(0,-.23,-.2,b.x,b.y,.02,a.x,a.y,.02);}const stoneGeo=new T.BufferGeometry();stoneGeo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));stoneGeo.computeVertexNormals();const stone=new T.Mesh(stoneGeo,gem);stone.position.set(0,-1.16,0);group.add(stone);const pts=shape.getPoints(70).map(p=>new T.Vector3(p.x,p.y-1.16,.08));tube(group,pts,.028,gold,true);for(const side of [-1,1])ball(group,side*.4,-1.61,.17,.065);}
   if(name==='bracelet'){group.rotation.x=.65;for(let i=0;i<24;i++){const a=i/24*Math.PI*2;ball(group,Math.cos(a)*1.45,Math.sin(a)*1.45,0,.17,i%3?jade:jadeLight);const b=a+Math.PI/24;ball(group,Math.cos(b)*1.45,Math.sin(b)*1.45,0,.052);}oval(group,0,0,0,1.45,1.45,.025);const f=flower(.38);f.position.set(0,-1.84,.02);group.add(f);oval(group,0,-1.57,.01,.065,.12,.018);}
   if(name==='ring'){
    // Illustrative wire-woven ring: open band, actual volume and individually strung beads.
    for(const offset of [-.09,0,.09]){const band=new T.Mesh(new T.TorusGeometry(.86,.035,8,80),gold);band.rotation.x=Math.PI/2;band.position.y=offset;group.add(band);}
    const face=new T.Group();face.position.y=.86;face.rotation.x=-.48;
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2;ball(face,Math.cos(a)*.58,Math.sin(a)*.58,0,.145,i%3?jade:jadeLight);}
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2;ball(face,Math.cos(a)*.29,Math.sin(a)*.29,.035,.15,jade);}
    ball(face,0,0,.055,.18,gem);oval(face,0,0,.03,.74,.74,.025);
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2,b=a+Math.PI*2/3;const points=[new T.Vector3(Math.cos(a)*.7,Math.sin(a)*.7,.1),new T.Vector3(Math.cos((a+b)/2)*.18,Math.sin((a+b)/2)*.18,.22),new T.Vector3(Math.cos(b)*.7,Math.sin(b)*.7,.1)];tube(face,points,.018);}
    group.add(face);group.rotation.x=.48;
   }
   return group;
  }

return {make,gold,jade,jadeLight,gem};
}
