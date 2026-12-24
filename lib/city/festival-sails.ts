import * as T from 'three';
import type { CityEngine } from './engine';

// The landmark factory emits five equal, non-indexed runs of cloth triangles.
// Their original UV charts all run from (0,0) to (1,1). The final sail has
// an asymmetric southern edge, so its metres per UV vary across the ridge.
function projection() {
  const material = new T.ShaderMaterial({
    uniforms: { bayVertices: { value: 1 }, brightness: { value: 0 } },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    clipping: true,
    toneMapped: false,
    vertexShader: `
      #include <common>
      #include <clipping_planes_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      uniform float bayVertices;
      varying vec2 chart;
      varying float bay;
      varying float illumination;
      void main(){
        chart=uv;
        bay=floor(float(gl_VertexID)/bayVertices);
        illumination=.64+.36*abs(dot(normal,normalize(vec3(.33,.91,-.21))));
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <clipping_planes_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      varying vec2 chart;
      varying float bay;
      varying float illumination;
      uniform float brightness;

      float edge(vec2 p,vec2 a,vec2 b){
        vec2 d=b-a;
        return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));
      }

      // Fold the projected disc into six sectors. Forks, a hollow centre
      // and small diamond tips resolve into a softer star at harbour scale.
      float snowCrystal(vec2 p,float angle){
        float r=length(p);
        float aa=max(.011,.46*length(fwidth(p)));
        if(r>1.18+aa) return 0.;
        float a=mod(atan(p.y,p.x+.00001)+angle+PI/6.,PI/3.)-PI/6.;
        vec2 q=r*vec2(cos(a),abs(sin(a)));
        float d=edge(q,vec2(.12,0.),vec2(.88,0.))-.033;
        d=min(d,edge(q,vec2(.46,0.),vec2(.66,.203))-.029);
        d=min(d,edge(q,vec2(.67,0.),vec2(.84,.156))-.026);
        d=min(d,edge(q,vec2(.27,0.),vec2(.32,.189))-.027);
        d=min(d,edge(q,vec2(.13,0.),vec2(.108,.064))-.021);
        d=min(d,abs(q.x-.92)+q.y-.074);
        d=min(d,length(q-vec2(.46,.215))-.033);
        float core=(1.-smoothstep(-aa,aa,d))*min(1.,.12/aa);
        return core+.21*exp(-14.*abs(d))+.06*exp(-2.5*r*r);
      }

      float flake(vec2 centre,float metres,float tilt){
        vec2 p=chart-centre;
        float width=bay<3.5?24.55:4.9+50.*centre.x;
        // Project onto the inclined membrane. Correct for the 48.6 metre
        // stagger of the two mast rows and the curve approaching each tip.
        float pitch=abs(2.*centre.x-1.);
        float shift=bay<3.5?48.6:48.6-centre.y*50.;
        vec2 local=vec2(p.x*mix(53.,72.,pitch),p.y*width-p.x*shift);
        return snowCrystal(local/min(metres,width*.42),tilt+.18*bay);
      }

      void main(){
        #include <clipping_planes_fragment>
        #include <logdepthbuf_fragment>
        float side=abs(2.*chart.x-1.);
        float ridge=sin(PI*chart.y);
        float wash=(.26+.74*pow(max(ridge,0.),.79))*(.67+.33*side)*illumination;
        vec3 lamp=mix(vec3(.77,.007,.015),vec3(.003,.46,.061),step(.5,mod(bay+.1,2.)));
        vec3 light=lamp*wash;
        float snow=flake(vec2(.115,.52),6.65,.16)
                  +flake(vec2(.88,.47),6.8,.43)
                  +flake(vec2(.49,.51),5.25,.07)
                  +flake(vec2(.292,.26),2.45,.54)
                  +flake(vec2(.692,.72),2.77,.24);
        light=mix(light,vec3(1.49,1.63,1.79),min(1.,snow));
        gl_FragColor=vec4(light,brightness*(.78+.175*min(snow,1.)));
        #include <colorspace_fragment>
      }`,
  });
  material.forceSinglePass = true;
  return material;
}

function findCloth(root: T.Object3D) {
  // Startup borrows a single visible landmark. The final holder can keep
  // medium and Ultra simultaneously. Never attach to the hotel or rigging.
  const holder = root.getObjectByName('Canada Place/medium');
  if (!holder?.visible) return;
  for (const child of holder.children) {
    if (!child.visible) continue;
    const fabric =
      child instanceof T.Group
        ? child.getObjectByName('Canada Place/fabric')
        : child;
    if (
      fabric instanceof T.Mesh &&
      fabric.visible &&
      fabric.name === 'Canada Place/fabric' &&
      fabric.material instanceof T.MeshStandardMaterial &&
      fabric.material.userData.canadaMembrane &&
      !fabric.geometry.index &&
      fabric.geometry.attributes.uv &&
      fabric.geometry.attributes.position.count % 15 === 0
    )
      return fabric;
  }
}

// Share the source geometry, transform and interior clipping plane. Do not
// replace the PTFE material: the snow and street-light owners retain their
// shader hooks across weather changes, and the native model owns disposal.
export function makeSails(e: CityEngine) {
  const light = projection();
  const centre = new T.Vector3();
  let image: T.Mesh<T.BufferGeometry, T.ShaderMaterial> | undefined;
  let disposed = false;
  return {
    update(camera: T.Camera) {
      if (disposed) return;
      const night = e.snowCover.night.value;
      const scene = e.christmas?.group.parent;
      const root = scene && scene !== e.scene ? scene : e.landmarks;
      if (
        !e.season.christmas ||
        !e.settings.buildings ||
        !root?.visible ||
        night <= 0.07
      ) {
        image?.removeFromParent();
        return;
      }
      const cloth = findCloth(root);
      if (!cloth) {
        image?.removeFromParent();
        return;
      }
      if (!image) {
        image = new T.Mesh(cloth.geometry, light);
        image.name = 'Canada Place • snowflake projection';
        image.raycast = () => {};
        image.userData.sheltered = true;
        image.userData.excludeFromSSAO = true;
      }
      if (image.parent !== cloth) {
        image.geometry = cloth.geometry;
        image.layers.mask = cloth.layers.mask;
        light.uniforms.bayVertices.value =
          cloth.geometry.attributes.position.count / 5;
        cloth.add(image);
      }
      light.clippingPlanes = cloth.material.clippingPlanes;
      const distance = camera.position.distanceTo(
        cloth.getWorldPosition(centre),
      );
      light.uniforms.brightness.value =
        T.MathUtils.smoothstep(night, 0.07, 0.78) *
        (1 - T.MathUtils.smoothstep(distance, 2400, 5900));
      image.visible = light.uniforms.brightness.value > 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      image?.removeFromParent();
      image = undefined;
      light.dispose();
    },
  };
}
