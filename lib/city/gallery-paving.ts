import * as T from 'three';

// Honed granite pavers on the plaza's actual grade. The reflected view vector
// gives wet pavement a moving streak of colour without a second city render.
export function makePaving(
  floor: (x: number, z: number) => number,
  night: { value: number },
  snow: { value: number },
) {
  const g = new T.PlaneGeometry(72, 52, 48, 34).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setY(i, floor(p.getX(i), p.getZ(i)) + 0.012);
  const m = new T.ShaderMaterial({
    uniforms: { night, snow },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `
   #include <common>
   #include <logdepthbuf_pars_vertex>
   varying vec2 plaza;
   varying vec3 eye;
   void main(){
    plaza=position.xz;
    eye=(vec4(cameraPosition-(modelMatrix*vec4(position,1.)).xyz,0.)*modelMatrix).xyz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    #include <logdepthbuf_vertex>
   }`,
    fragmentShader: `
   #include <common>
   #include <logdepthbuf_pars_fragment>
   uniform float snow, night;
   varying vec2 plaza;
   varying vec3 eye;
   float grain(vec2 p){
     vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
     q+=dot(q,q.yzx+33.33);
     return fract((q.x+q.y)*q.z);
   }
   float field(vec2 p){
     vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
     return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),mix(grain(i+vec2(0,1)),grain(i+vec2(1)),f.x),f.y);
   }
   float bounce(vec2 toLamp,vec2 v,float height,float rough){
     float dist=dot(toLamp,toLamp);
     vec2 d=toLamp-v*height;
     return (1./(1.+dist*.072)+rough*exp(-.19*dot(d,d)))/(1.+.002*dist);
   }
   void main(){
     #include <logdepthbuf_fragment>
     vec2 p=plaza;
     float r=length(p);
     vec2 tile=p*vec2(.9,1.8);
     tile.x+=.5*mod(floor(tile.y),2.);
     float stone=grain(floor(tile));
     vec2 joint=abs(fract(tile+.5)-.5);
     vec2 fw=max(vec2(.002),fwidth(p*vec2(.9,1.8)));
     vec2 edge=1.-smoothstep(vec2(0.),fw+.007,joint);
     float vein=max(edge.x,edge.y)*min(1.,.03/max(fw.x,fw.y));
     float fleck=field(p*33.);
     float patches=field(p*.87)*.56+field(p*4.)*.23+fleck*.21;
     float tracks=exp(-.16*(r-9.9)*(r-9.9))+.56*exp(-.04*p.x*p.x);
     float cover=smoothstep(.14,1.,snow+(patches-.52)*1.38-.21*tracks)*min(1.,snow*6.);
     vec3 granite=vec3(.172,.202,.247)*(.62+stone*.55+.18*fleck-.35*vein);
     vec3 colour=mix(granite,vec3(.69,.79,.9)*(.9+.16*patches),cover);
     colour*=mix(vec3(.95,.99,1.),vec3(.065,.096,.163),night);
     vec2 v=eye.xz/max(1.2,eye.y)+vec2(fleck-.5,stone-.5)*.15;
     float gloss=(1.-.9*cover)*(.4+1.3*fleck)*(.32+patches);
     vec2 side=vec2(abs(p.x),p.y);
     vec2 sv=vec2(sign(p.x)*v.x,v.y);
     float amber=bounce(side-vec2(18.5,1.),sv,2.65,gloss)+
                 bounce(side-vec2(14.,-10.),sv,3.,gloss)+
                 .7*bounce(vec2(side.x-25.,mod(side.y,12.)-5.),sv,3.,gloss);
     vec3 reflected=vec3(.46,.208,.047)*amber;
     float ring=exp(-.12*(r-7.3)*(r-7.3));
     vec2 spec=p-v*4.;
     float blue=exp(-.037*dot(spec,spec))*gloss+ring;
     reflected+=mix(vec3(.055,.192,.49),vec3(.38,.073,.18),.5+.46*sin(p.x*.9+p.y*1.2))*(blue+.56*gloss*exp(-.08*pow(abs(length(p-v*2.)-6.),2.)));
     colour+=reflected*mix(.055,1.,night)*(.62+.39*patches-.18*vein);
     float shadow=1.-smoothstep(6.2,8.1,r);
     shadow+=1.-smoothstep(1.1,3.4,length(side-vec2(18.7,-sign(p.x))));
     colour*=1.-shadow*.64;
     float alpha=(1.-smoothstep(28.,36.,side.x))*(1.-smoothstep(20.,26.,abs(p.y)));
     gl_FragColor=vec4(colour,alpha);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,
  });
  const paving = new T.Mesh(g, m);
  paving.name = 'North plaza granite';
  paving.renderOrder = -2;
  paving.userData.excludeFromSSAO = true;
  paving.raycast = () => {};
  return paving;
}
