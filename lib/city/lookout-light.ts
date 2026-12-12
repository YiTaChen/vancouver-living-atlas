import * as THREE from 'three';
import type { CityEngine } from './engine';

/** Bind the same material after direct construction or worker rehydration.
 * The compact worker packet only needs the ordinary geometry and colours. */
export function lightLookout(group: THREE.Group, city: CityEngine) {
  const sky = city.uniforms.skyHorizon,
    zenith = city.uniforms.skyZenith;
  if (!sky || !zenith || !group.name.startsWith('Harbour Centre')) return;
  for (const o of group.children) {
    if (
      !(o instanceof THREE.Mesh) ||
      !(o.material instanceof THREE.MeshStandardMaterial)
    )
      continue;
    const panoramic = o.name.includes('panoramic');
    if (/concrete frames|concrete shaft/.test(o.name)) {
      stoneFinish(o.material);
      continue;
    }
    if (!panoramic && !/occupied windows|recessed windows/.test(o.name))
      continue;
    const mat = o.material;
    mat.customProgramCacheKey = () => 'lookout-glass-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uInlet = sky;
      const bank = city.sky?.material.uniforms.atlasCloudBank;
      if (bank) shader.uniforms.uInletCloud = bank;
      shader.vertexShader =
        'varying vec3 vLook;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vLook=position;',
        );
      shader.fragmentShader = 'varying vec3 vLook;\n' + shader.fragmentShader;
      if (bank)
        shader.fragmentShader =
          '#define LOOK_CLOUD\n uniform sampler2D uInletCloud;\n' +
          shader.fragmentShader;
      shader.uniforms.uVault = zenith;
      shader.uniforms.uDusk = city.uniforms.night;
      shader.uniforms.uObservation = { value: panoramic ? 1 : 0 };
      shader.fragmentShader =
        'uniform vec3 uInlet,uVault; uniform float uDusk, uObservation;\n' +
        shader.fragmentShader.replace(
          '#include <lights_fragment_end>',
          `
        #include <lights_fragment_end>
        vec3 incident=inverseTransformDirection(normalize(-vViewPosition),viewMatrix);
        vec3 north=normalize(inverseTransformDirection(normal,viewMatrix));
        vec3 sight=reflect(incident,north);
        vec3 world=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        float bearing=atan(sight.z,sight.x);
        float ridge=.045*sin(bearing*7.)+.029*sin(bearing*23.)+.065;
        float shore=1.-smoothstep(ridge-.026,ridge+.02,sight.y);
        vec3 vault=mix(uInlet,uVault,smoothstep(-.06,.52,sight.y));
        vec3 view=vault*mix(vec3(.69,.88,.99),vec3(.13,.18,.21),shore);
        #ifdef LOOK_CLOUD
        vec2 flow=sight.xz/(.145+abs(sight.y))*vec2(.097,.15)+vec2(.31,.72);
        float cloud=textureLod(uInletCloud,flow,1.).x;
        view+=smoothstep(.44,.68,cloud)*uInlet*(.45-.29*shore);
        #endif
        float az=fract(bearing*3.82);
        vec2 ring=vLook.xz-vec2(.288,12.902);
        float panel=atan(ring.y,ring.x)*7.63944;
        float bay=fract(panel+.5);
        float ceiling=(vLook.y-136.)/6.67;
        if(vLook.y>143.)ceiling=(vLook.y-144.)/6.8;
        float shade=1.-.55*smoothstep(.72,.98,ceiling);
        float jamb=smoothstep(.01,.095,min(bay,1.-bay));
        float angular=fract(sin(floor(panel+.5)*29.84)*2394.21);
        float tenant=fract(sin(dot(floor(vLook.xz*.236),vec2(21.73,11.55))+floor(vLook.y/3.32)*17.33)*7644.12);
        float spec=.27+.47*pow(1.-abs(dot(incident,north)),2.);
        float room=fract(world.y*.305);
        float strip=1.-smoothstep(.0,.095,abs(room-.44));
        float ambient=.18+.82*mix(tenant, angular,uObservation);
        float lintel=smoothstep(.65,.77,fract((vLook.y-22.)/3.32));
        vec2 line=abs(fract(vLook.xz/vec2(35.,37.)*9.+.5)-.5);
        float bar=1.-smoothstep(.0,.024,min(line.x,line.y));
        vec3 cityGlass=vec3(.077,.091,.097)*(.72+tenant*.6);
        view+=cityGlass;
        if(uObservation<.5)view*=1.-.34*lintel-.48*bar;
        vec3 panes=view*(spec+.21*uObservation)*(.75+.47*ambient);
        if(uObservation>.5){
          float returnLight=1.-smoothstep(.018,.08,abs(ceiling-.82));
          float point=(1.-smoothstep(.03,.115,abs(bay-.53)))*returnLight;
          panes*=shade*(.66+.34*jamb);
          panes+=vec3(1.,.83,.54)*(.06+uDusk)*point;
          totalEmissiveRadiance*=shade*(.43+.57*jamb);
        }
        reflectedLight.indirectSpecular+=panes;
        totalEmissiveRadiance*=.18+.59*ambient+.49*strip;
        totalEmissiveRadiance+=vec3(1.,.65,.32)*uDusk*uObservation*(.31*strip+.1*step(.87,az));
      `,
        );
    };
  }
}

// All dirt and reveal coordinates use the landmark's metre frame. The
// observation core, parapets and roof plant stay registered through LOD changes.
function stoneFinish(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'lookout-concrete-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vPier;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vPier=position;',
      );
    shader.fragmentShader =
      'varying vec3 vPier;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    float radius=length(vPier.xz-vec2(.288,12.902));
    vec2 col=abs(fract(vPier.xz*vec2(.257143,.243243))-.5);
    float grain=.50*sin(7.*vPier.x+2.*vPier.z)+.31*sin(vPier.z*17.-vPier.y*.95)+.19*cos(32.*vPier.y+vPier.x);
    float joint=abs(fract((vPier.y-22.)/3.32)-.5);
    float stain=.07*grain+.095*smoothstep(.23,.49,min(col.x,col.y));
    float patina=.91+stain-.12*smoothstep(.28,.45,joint);
    if(vPier.y>115.9 && vPier.y<117.05){
      float shadowCore=smoothstep(6.1,13.,radius);
      vec2 vent=abs(vPier.xz-vec2(0.,-11.3))-vec2(14.4,2.74);
      float ventAO=smoothstep(.0,1.74,length(max(vent,vec2(.0))));
      vec2 jointGrid=abs(fract(vPier.xz*vec2(.38,.28))-.5);
      float seam=1.-smoothstep(.0,.037,min(jointGrid.x,jointGrid.y));
      patina=(.42+.12*grain-.12*seam)*(.43+.57*shadowCore)*(.47+.53*ventAO);
    }else if(vPier.y>116.8 && vPier.y<129. && radius<7.) {
      patina*=.74-.36*smoothstep(120.,128.,vPier.y);
    }
    diffuseColor.rgb*=patina;
    `,
      );
  };
}
