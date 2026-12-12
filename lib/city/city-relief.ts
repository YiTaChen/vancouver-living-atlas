import { GROUND_GRID } from './ground-occlusion';

/** The same GIS relief drives soft directional shadows and reflected silhouettes.
 * The packed grid uses world metres, including the elevation of each podium.
 * Keep everything in the receiver pass. No scene captures or frame history. */
export function cityReliefShader(building: boolean) {
  return `
    #define ATLAS_CITY_RELIEF
    uniform vec4 uCitySolar;
    ${building ? 'uniform sampler2D uGroundCover, uPaneClouds, uRooms; uniform float uPaneTime;' : ''}
    const vec2 districtOrigin = vec2(${GROUND_GRID.x}.0, ${GROUND_GRID.z}.0);
    const float districtScale = 1.0 / ${GROUND_GRID.span}.0;
    vec3 atlasObstruction(vec3 p,float lod,float softness) {
      vec2 uv=(p.xz-districtOrigin)*districtScale;
      vec4 data=textureLod(uGroundCover,uv,lod);
      float weight=smoothstep(.09,.78,data.x);
      float inv=1./max(.06,data.x);
      float roof=data.b*318.75*inv;
      float side=weight*smoothstep(-softness,softness,roof-p.y);
      return vec3(side,roof,data.w*inv);
    }
    // Step across several different block sizes, with a broader penumbra
    // for distant occluders. A normal bias keeps a wall from shading itself.
    float districtShadow(vec3 pos,vec3 n) {
      if(uCitySolar.w<.01 || pos.y>300.) return 0.;
      vec3 start=pos+n*2.0;
      vec3 slope=uCitySolar.xyz / max(.34,length(uCitySolar.xz));
      float shade=0.;
      float d=5.;
      for(int i=0;i<11;i++){
        vec3 q=start+slope*d;
        if(q.y>290. || shade>.995) break;
        vec3 occluder=atlasObstruction(q,min(d*.006,1.3),2.+d*.051);
        shade=max(shade,occluder.x);
        d=d*1.252+3.9;
      }
      return shade*uCitySolar.w;
    }
    ${building ? reflectedDistrict : ''}
  `;
}

export function citySunOcclusion(building: boolean) {
  // Direct lighting may already be shadowed in High/Ultra. The second term
  // affects only sky bounce in the shadow, preserving room and lamp radiance.
  return `
    vec3 receiverN=${building ? 'normalize(vArchitectureNormal)' : 'vec3(0.,1.,0.)'};
    float cityCast=districtShadow(wxPos,receiverN);
    float front=smoothstep(.0,.16,dot(receiverN,uCitySolar.xyz));
    float darkSide=uCitySolar.w*(1.-front)*${building ? '.22' : '0.'};
    reflectedLight.directDiffuse *= 1.-.88*cityCast;
    reflectedLight.directSpecular *= 1.-.94*cityCast;
    reflectedLight.indirectDiffuse *= vec3(1.)-vec3(1.,.86,.61)*max(darkSide,.245*cityCast);
  `;
}

const reflectedDistrict = `
  // Return the local skyline in the reflected direction, including its
  // parallax and a loose indication of floor bands, not a mirror image.
  vec3 districtGlass(vec3 at,vec3 n,vec3 ray,vec3 sky,vec3 horizon,float night,float distanceToEye) {
    vec3 start=at+2.9*n;
    vec3 dir=ray/max(length(ray.xz),.28);
    vec2 uv=ray.xz/(max(.0,ray.y)+.105)*vec2(.097,.15)+vec2(.31,.72)+uPaneTime*vec2(.00031,-.00016);
    float clouds=smoothstep(.45,.625,textureLod(uPaneClouds,uv,1.25).r);
    float sunward=clamp(dot(ray,uCitySolar.xyz),0.,1.);
    float glare=1./(1.+(1.-sunward)*135.);
    float daylight=uCitySolar.w;
    vec3 vault=sky*mix(vec3(.72,.83,.95),vec3(1.),sunward*.56);
    vault+=horizon*clouds*(.36+.68*daylight)*smoothstep(-.06,.24,ray.y);
    vault+=vec3(1.75,1.17,.61)*glare*daylight;
    vec3 ground=horizon*vec3(.185,.21,.225);
    vec3 colour=mix(ground,vault,smoothstep(-.32,.025,ray.y));
    float reach=1.-smoothstep(820.,1950.,distanceToEye);
    if(reach<.01) return colour;
    float d=7.,coverage=0.;
    vec3 buildings=vec3(0.);
    for(int i=0;i<14;i++){
      vec3 q=start+dir*d;
      if(q.y>265. || q.y< -2. || coverage>.992) break;
      vec3 hit=atlasObstruction(q,clamp(.0012*distanceToEye+.003*d,.0,1.65),1.65+.029*d);
      float a=hit.x*(1.-coverage);
      if(a>.001){
        float light=hit.z;
        float level=.98-.31*smoothstep(.29,.47,abs(fract((q.y-hit.y)/3.45)-.5));
        float tint=.089+light*.33;
        vec3 tower=horizon*mix(vec3(.77,.96,1.07),vec3(1.08,1.,.91),light)*tint;
        tower*=mix(level,1.,smoothstep(100.,400.,d+distanceToEye*.61));
        tower+=night*vec3(.055,.038,.02)*step(.72,light);
        buildings+=tower*a;
        coverage+=a;
      }
      d=d*1.18+5.;
    }
    return mix(colour,colour*(1.-coverage)+buildings,reach);
  }
`;
