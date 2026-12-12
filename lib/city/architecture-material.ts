import * as THREE from 'three';
import { sampleAtmosphere } from './atmosphere';
import { FLAT_ROOF_FINISHES } from './building-surface-palette';
import { STREET_SHOWCASE_GLSL } from './street-quality-profile';

type Shader = Parameters<THREE.MeshStandardMaterial['onBeforeCompile']>[0];

/** Original architectural weathering and glazing, layered on the shared PBR
 * surface and metre-based pane mask. No additional city draw call.
 * Interior parallax is an appearance approximation, not traversable rooms. */
export function installArchitectureSurface(
  shader: Shader,
  atmosphere?: {
    skyHorizon?: THREE.IUniform<THREE.Color>;
    skyZenith?: THREE.IUniform<THREE.Color>;
  },
) {
  const fallback = sampleAtmosphere(14);
  shader.uniforms.uAtlasSkyHorizon = atmosphere?.skyHorizon ?? {
    value: fallback.horizon,
  };
  shader.uniforms.uAtlasSkyZenith = atmosphere?.skyZenith ?? {
    value: fallback.zenith,
  };
  shader.uniforms.uFlatRoofFinish = {
    value: FLAT_ROOF_FINISHES.map((finish) => {
      const color = new THREE.Color().setRGB(
        ...finish.colorSRGB,
        THREE.SRGBColorSpace,
      );
      return new THREE.Vector4(color.r, color.g, color.b, finish.roughness);
    }),
  };
  shader.vertexShader =
    `varying vec3 vArchitectureWorld;
varying vec3 vArchitectureNormal;\n` + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    vArchitectureWorld=(modelMatrix*vec4(transformed,1.0)).xyz;
    vArchitectureNormal=normalize(mat3(modelMatrix)*normal);
  `,
  );
  shader.fragmentShader =
    `uniform vec3 uAtlasSkyHorizon, uAtlasSkyZenith;
uniform vec4 uFlatRoofFinish[3];
varying vec3 vArchitectureWorld;
varying vec3 vArchitectureNormal;
${STREET_SHOWCASE_GLSL}
float architectureHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
// Width and distance are fractions of a bay or storey. Analytic coverage
// avoids growing fine metalwork to a full pixel as the camera moves away.
float architectureLine(float d,float halfWidth,float footprint){
  return clamp((halfWidth+footprint-abs(d))/(2.0*footprint),0.0,min(1.0,halfWidth/footprint));
}
float architectureNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(architectureHash(i),architectureHash(i+vec2(1,0)),f.x),
    mix(architectureHash(i+vec2(0,1)),architectureHash(i+vec2(1,1)),f.x),f.y);
}\n` + shader.fragmentShader;

  // Keep the one per-fragment corridor lookup for colour and roughness. Roof
  // fragments retain zero without evaluating distances along either street.
  shader.fragmentShader = shader.fragmentShader.replace(
    'vec3 architectureGlassReflection=vec3(0.0);',
    'vec3 architectureGlassReflection=vec3(0.0); float streetArchitectureWeight=0.0;',
  );

  const mark = 'facadeNormal=uBrickWeights[facadeStyle]*(1.0-facadePane);';
  shader.fragmentShader = shader.fragmentShader.replace(
    mark,
    `${mark}
    // Each wall retains its shared floor/bay coordinates. Recess shading and
    // view-dependent interior shift therefore stay aligned with physical frames.
    vec2 paneUV=clamp((grid-bounds.xz)/max(vec2(.1),bounds.yw-bounds.xz),0.0,1.0);
    paneUV=mix(paneUV,clamp(vec2((grid.x-.08)/.84,
      (vFacade.y-vBaseWindow.x)/max(.1,vBaseWindow.y-vBaseWindow.x)),0.0,1.0),lowerPane);
    vec3 wallNormal=normalize(vArchitectureNormal);
    vec3 toEye=normalize(cameraPosition-vArchitectureWorld);
    vec3 alongWall=cross(wallNormal,vec3(0,1,0));
    float facing=max(.22,abs(dot(toEye,wallNormal)));
    float fresnel=pow(1.0-min(1.0,facing),3.0);
    bool curtainWall=facadeStyle==4;
    bool modern=facadeStyle>=2 && facadeStyle<=4;
    float detail=1.0-smoothstep(.045,.21,max(aa.x,aa.y));
    vec2 paneAA=aa/max(vec2(.25),bounds.yw-bounds.xz);

    // The reflected vault spans the entire wall. Intersect the reflected ray
    // with an imaginary opposite frontage 38 m away. A soft, irregular skyline
    // provides parallax without a cubemap pass or a hard daytime mirror.
    vec3 ray=reflect(-toEye,wallNormal);
    vec3 skyTint=mix(uAtlasSkyHorizon,uAtlasSkyZenith,smoothstep(.015,.70,ray.y));
    vec2 opposite=vec2(vFacade.x,vFacade.y)+vec2(dot(ray,alongWall),ray.y)*(38.0/facing);
    float block=opposite.x/(18.0+mod(buildingSeed,14.0))+mod(buildingSeed,13.0);
    float blockSeed=architectureHash(vec2(floor(block),buildingSeed));
    float skyline=10.0+blockSeed*(modern?48.0:24.0);
    float softEdge=smoothstep(.0,.055+blockSeed*.12,min(fract(block),1.0-fract(block)));
    float silhouette=(1.0-smoothstep(skyline-4.0,skyline+4.0,opposite.y))*softEdge;
    float skylineDetail=1.0-smoothstep(.025,.30,fwidth(block));
    float streetBounce=1.0-smoothstep(-12.0,9.0,opposite.y);
    float occlusion=mix(.25*(1.0-smoothstep(8.0,58.0,opposite.y)),
      silhouette*(.32+.24*blockSeed),skylineDetail);
    vec3 reflectedSky=skyTint*(1.0-max(occlusion,streetBounce*.46));
    reflectedSky*=mix(glazingTint,vec3(1.0),fresnel*.75);
    // Adjacent faces see different sections of the vault. Shade the lower
    // floors of towers where nearby blocks screen most of the sky.
    float upperFloor=smoothstep(3.0,max(30.0,vTop*.82),vFacade.y);
    float aspect=.5+.5*dot(wallNormal.xz,vec2(.88,-.475));
    float paneCoating=mix(.63,1.09,mod(buildingSeed,17.0)/16.0);
    float openSky=mix(.53,1.0,upperFloor)*mix(.70,1.17,aspect);
    reflectedSky*=mix(paneCoating*openSky,1.0,.58*uNight);
    // Slight differences in pane alignment break up broad reflections.
    // A storey shares a coating batch, independent of room occupancy.
    float coating=architectureHash(vec2(buildingSeed,cellId.y));
    float lean=architectureHash(vec2(buildingSeed,cellId.x));
    reflectedSky*=1.0+bayDetail*(.21*(coating-.5)+.20*(lean-.5));
    if(modern && (vFacade.z-float(facadeStyle))<.1){
      float finish=mod(buildingSeed,11.0);
      vec3 tint=finish<3.0 ? vec3(.78,1.14,1.01) : finish<5.0 ?
        vec3(1.21,1.0,.80) : vec3(.91,1.0,1.10);
      reflectedSky*=mix(tint,vec3(1.0),uNight*.74);
    }
    // A larger share of the dusk vault remains visible on unlit panes.
    architectureGlassReflection=reflectedSky*((curtainWall?.36:.255)+.35*fresnel+.44*uNight)
      *(1.0+(variation-.5)*.12*bayDetail);

    // Each pane can reveal a room, a lowered shade or a curtain. Use separate
    // stable values for furnishing, shade height and occupancy so lit rooms
    // do not all have the same decor. Parallax remains behind the metalwork.
    float decor=fract(variation*17.0+.37);
    float shadeHeight=fract(variation*43.0+.23);
    vec2 shift=vec2(dot(toEye,alongWall),toEye.y)*(.20/facing);
    vec2 room=clamp(paneUV-shift,0.0,1.0);
    float sideWall=smoothstep(.0,.12,min(room.x,1.0-room.x));
    float ceiling=smoothstep(.78,.96,room.y);
    float floorMask=1.0-smoothstep(.08,.25,room.y);
    float furniture=(1.0-smoothstep(.09,.14,abs(room.x-(.18+decor*.62))))
      *(1.0-smoothstep(.21,.26,room.y-shadeHeight*.13))*smoothstep(.05,.10,room.y)
      *step(.32,shadeHeight);
    vec3 roomColor=mix(vec3(.066,.092,.102),vec3(.18,.157,.125),decor);
    roomColor*=mix(.63,1.0,sideWall)*(1.0-.37*furniture);
    roomColor=mix(roomColor,vec3(.21,.205,.18),ceiling*.65);
    roomColor=mix(roomColor,vec3(.19,.154,.123),floorMask*.56);
    float shade=step(.54,decor)*smoothstep(-paneAA.y,paneAA.y,
      paneUV.y-(.17+.76*shadeHeight)-shift.y*.08);
    float curtain=step(decor,.25)*(1.0-smoothstep(.06,.14+.22*shadeHeight,
      min(room.x,1.0-room.x)));
    float fabric=max(shade,curtain);
    roomColor=mix(roomColor,vec3(.32,.31,.27),fabric*.8);
    float slats=architectureLine(fract(paneUV.y*21.0)-.5,.12,paneAA.y*21.0);
    float blindShadow=shade*slats*(1.0-smoothstep(.009,.023,paneAA.y));
    roomColor*=1.0-.30*blindShadow;
    vec3 enrichedGlass=mix(vec3(.135,.152,.157),roomColor,bayDetail)*glazingTint;

    // Slim gasket, shadowed head and brighter sill. Subdivide wide modern
    // bays; leave the small domestic panes free of commercial transoms.
    vec2 edge=min(paneUV,1.0-paneUV);
    float reveal=detail*(1.0-smoothstep(.0,.105,min(edge.x,1.0-paneUV.y)));
    float divider=architectureLine(paneUV.x-.5,curtainWall?.012:.018,paneAA.x);
    float transom=architectureLine(paneUV.y-.78,.012,paneAA.y);
    float gasket=max(architectureLine(edge.x,.021,paneAA.x),
      architectureLine(edge.y,.022,paneAA.y));
    float frame=detail*max(gasket,max(divider*(modern?1.0:lowerPane),
      transom*((curtainWall || facadeStyle==0)?1.0:lowerPane)));
    float bevel=architectureLine(paneUV.x-.49,.005,paneAA.x)
      +architectureLine(edge.y-.015,.005,paneAA.y);
    vec3 aluminium=vec3(.11,.135,.15)+min(1.0,bevel)*vec3(.28,.30,.31);
    enrichedGlass=mix(enrichedGlass*(1.0-.39*reveal),aluminium,frame);
    architectureGlassReflection*=(1.0-.8*frame)*(1.0-.43*reveal);

    // The street lighting pass can still dim occupied rooms late at night.
    // At subpixel scale retain their average energy, not isolated bright dots.
    float occupied=step(.66,variation);
    float lightLevel=(.21+.38*shadeHeight)*(1.0-.41*fabric-.38*furniture-.14*blindShadow)
      *mix(.57,1.0,sideWall)*(1.0-.38*floorMask)*(1.0-.50*reveal)*(1.0-frame);
    lightLevel*=.74+.35*smoothstep(.12,.75,room.y)-.32*ceiling;
    facadeLamp=mix(vec3(1.0,.54,.24),vec3(.86,.89,.83),
      mix(.28,decor*(curtainWall?.94:.56),bayDetail));
    facadeLit=facadePane*uNight*mix(.10,occupied*lightLevel,bayDetail);

    // Preserve the material atlas. Give slab edges continuous shadow lines,
    // narrow sill highlights and a building-specific cadence of deeper piers.
    float weather=architectureNoise(vFacade.xy*vec2(.23,.11)+buildingSeed);
    vec3 enrichedWall=wall*(.90+weather*.20);
    enrichedWall*=mix(.84,1.04,upperFloor);
    // Fine precast panel breaks and drip marks interrupt blank jambs.
    if (facadeStyle >= 1 && facadeStyle <= 4) {
      float jointX=architectureLine(min(grid.x,1.0-grid.x),.004,aa.x);
      float jointY=architectureLine(min(grid.y,1.0-grid.y),.004,aa.y);
      float castTint=architectureHash(vec2(cellId.x+buildingSeed,cellId.y));
      enrichedWall*=(1.0-.33*max(jointX,jointY))*(1.0+(castTint-.5)*.105*bayDetail);
    }
    float footStain=1.0-smoothstep(vLayout.w+.1,vLayout.w+2.4,vFacade.y);
    enrichedWall*=1.0-footStain*.09;
    float slab=step(pattern.y,vFacade.y)*bayDetail;
    float joint=architectureLine(min(grid.y,1.0-grid.y),.018,aa.y);
    enrichedWall*=1.0-joint*slab*(modern?.27:.085);
    if(modern){
      float pierPitch=2.0+mod(buildingSeed,3.0);
      float pierDistance=abs(mod(cell.x+.5*pierPitch,pierPitch)-.5*pierPitch);
      float pier=architectureLine(pierDistance,curtainWall?.05:.092,aa.x)*bayDetail;
      float spandrel=smoothstep(bounds.w-aa.y,bounds.w+aa.y,grid.y)
        +1.0-smoothstep(bounds.z-aa.y,bounds.z+aa.y,grid.y);
      float soffit=smoothstep(.89,1.0,grid.y);
      float sill=architectureLine(grid.y-bounds.z+.035,.025,aa.y);
      enrichedWall*=1.0+slab*(sill*.21-soffit*.24);
      if(curtainWall){
        // Opaque insulated glass below each row reflects the same skyline
        // more faintly, softening the concrete grid around taller towers.
        float panel=slab*min(1.0,spandrel)*(1.0-pier);
        enrichedWall=mix(enrichedWall,enrichedWall*vec3(.55,.68,.73)
          +reflectedSky*.085,panel*.83);
      }
      enrichedWall*=1.0+pier*.15;
      float seam=architectureLine(grid.x-.5,.006,aa.x);
      enrichedWall*=1.0-seam*.18*detail;
    }
    if(facadeStyle==5){
      // The Blender-authored cedar tile already contains the lap courses.
      // Keep only the window trim here to avoid two overlapping cladding grids.
      float trim=(1.0-smoothstep(.015,.025+aa.x,abs(grid.x-bounds.x)))+(1.0-smoothstep(.015,.025+aa.x,abs(grid.x-bounds.y)));
      float trimHeight=smoothstep(bounds.z-aa.y,bounds.z+aa.y,grid.y)*(1.0-smoothstep(bounds.w-aa.y,bounds.w+aa.y,grid.y))*valid;
      enrichedWall=mix(enrichedWall,vec3(.63,.65,.61),min(1.0,trim)*trimHeight*.24);
    }
    // The bounded street pilot strengthens existing recesses instead of adding
    // another pane grid, texture layer or architectural classification. Branch
    // at zero to leave every non-pilot surface's original arithmetic intact.
    streetArchitectureWeight=atlasStreetShowcaseWeight(vArchitectureWorld.xz);
    if(streetArchitectureWeight>0.0){
      float streetLowerStorey=1.0-smoothstep(vLayout.w-.4,vLayout.w+1.5,vFacade.y);
      float streetPaneEdge=min(min(paneUV.x,1.0-paneUV.x),min(paneUV.y,1.0-paneUV.y));
      float streetRecess=1.0-smoothstep(.018,.12,streetPaneEdge);
      enrichedGlass*=1.0-streetArchitectureWeight*(.03+streetRecess*.16);
      architectureGlassReflection*=1.0-streetArchitectureWeight*(.16+streetRecess*.16)*(1.0-fresnel*.55);
      enrichedWall*=1.0-streetArchitectureWeight*(.014+streetLowerStorey*.04);
    }
    diffuseColor.rgb=mix(enrichedWall,enrichedGlass,facadePane);
    if(facadeStyle==5 && vBaseWindow.y<-.5){
      vec2 door=vec2(abs(vFacade.x-vBaseWindow.x),vFacade.y+vBaseWindow.y+1.0);
      vec2 doorAA=max(fwidth(vFacade.xy),vec2(.006));
      float panel=(1.0-smoothstep(.43-doorAA.x,.43+doorAA.x,door.x))*smoothstep(-doorAA.y,doorAA.y,door.y)*(1.0-smoothstep(2.15-doorAA.y,2.15+doorAA.y,door.y));
      vec3 paint=mix(vec3(.10,.15,.14),vec3(.23,.19,.145),mod(buildingSeed,3.0)/2.0);
      float recess=smoothstep(.02,.06,door.x)*smoothstep(.03,.10,door.y)*(1.0-smoothstep(2.05,2.13,door.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,paint*mix(.7,1.0,recess),panel);
      facadePane*=1.0-panel; facadeLit*=1.0-panel;
    }
  `,
  );
  // Roof UVs retain their existing negative sentinel and authored metre frame.
  // Pitched roofs use the shared shingle tile; flat roofs use asphalt/membrane.
  const roof = `
    if(vFacade.x<0.0){
      vec2 roofUv=cityMetres;
      float roofSeed=architectureHash(vec2(floor(vFacade.w+.5),18.0));
      float roofWeather=architectureNoise(roofUv*.13);
      vec3 roofColor=cityFinish.color;
      if(vFacade.y>= -1.5){
        int roofFinish=int(clamp(floor(vRoofFinish+.5),0.0,2.0));
        roofColor=uFlatRoofFinish[roofFinish].rgb*cityFinish.color/max(uCityAverageColor[7],vec3(.025));
      }
      diffuseColor.rgb=roofColor*(.93+roofWeather*.1)*(0.94+roofSeed*.12);
      if(vFacade.y>= -1.5){
        vec2 roofGrid=fract(roofUv/3.8+roofSeed);
        vec2 roofAA=max(fwidth(roofUv/3.8),vec2(.002));
        float roofJoint=1.0-smoothstep(.0,.014+roofAA.x,min(roofGrid.x,1.0-roofGrid.x));
        roofJoint=max(roofJoint,1.0-smoothstep(.0,.014+roofAA.y,min(roofGrid.y,1.0-roofGrid.y)));
        diffuseColor.rgb*=1.0-roofJoint*.08;
      }
    }
  `;
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <roughnessmap_fragment>',
    `${roof}\n#include <roughnessmap_fragment>`,
  );
  shader.fragmentShader = shader.fragmentShader.replace(
    'roughnessFactor=mix(cityFinish.roughness,pattern.w,facadePane);',
    `roughnessFactor=mix(cityFinish.roughness,pattern.w,facadePane);
    if(vFacade.x<0.0 && vFacade.y>= -1.5) roughnessFactor=uFlatRoofFinish[int(clamp(floor(vRoofFinish+.5),0.0,2.0))].w;
    roughnessFactor=clamp(roughnessFactor+(architectureNoise(vArchitectureWorld.xz*.3)-.5)*.045*(1.0-facadePane),.17,.97);
    if(vFacade.x>=0.0){
      if(streetArchitectureWeight>0.0) roughnessFactor=clamp(roughnessFactor+streetArchitectureWeight*(.018*(1.0-facadePane)-.045*facadePane),.17,.97);
    }`,
  );
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
    if(vFacade.x>=0.0) reflectedLight.indirectSpecular+=architectureGlassReflection*facadePane;`,
  );
}
