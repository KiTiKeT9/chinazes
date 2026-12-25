import * as T from 'three';
import { createBlink, voiceShape } from './chezFace.mjs';

// Coordinates are in the front reference's 887 x 1774 design space.
// The eyelid, lashes and lip contours are evaluated on the curved head itself.
const faceShader = `
varying vec3 vFace;
varying float vFacing;
uniform vec3 expression;
uniform float mood;

float maskEdge(float d, float blur) {
  return 1.0-smoothstep(-blur,blur,d);
}
vec3 eyelid(vec3 skin, vec2 pos, float side, float blink) {
  vec2 p = pos - (side<0. ? vec2(395.,176.) : vec2(475.,169.));
  p.y += .10*p.x;
  float u = p.x/21.;
  float curve = max(0.,1.-u*u);
  float lower = 3.+8.*curve;
  float upper = mix(-1.-11.*curve, lower-2.,blink);
  float lid = maskEdge(abs(u)-1.,.11)*maskEdge(-12.*curve-2.-p.y,3.)*maskEdge(p.y-upper,1.);
  vec3 tone = mix(vec3(.69,.31,.25), vec3(.96,.54,.43), smoothstep(-10.,10.,p.y));
  skin = mix(skin, tone,lid);
  float lash=maskEdge(abs(p.y-upper)-1.75,1.)*maskEdge(abs(u)-1.05,.1);
  return mix(skin,vec3(.023,.007,.012),lash);
}
vec3 lips(vec3 skin,vec2 pos,float jaw,float width) {
  vec2 p=pos-vec2(442.,227.);
  p.y += .09*p.x + mood * 3.8 * min(1.,p.x*p.x/320.);
  // Soft falloff into the cheeks. Both mouth corners remain attached to the face.
  float fade=maskEdge(abs(p.x)-22.,4.)*maskEdge(abs(p.y-2.)-12.,4.);
  skin=mix(skin,vec3(.969,.657,.565),fade);
  float x=p.x/(18.5*width);
  float shape=max(0.,1.-x*x);
  float top=-2.5+3.4*shape-jaw*5.*shape;
  float bottom=top+17.5*jaw*pow(shape,.74);
  float aa=clamp(fwidth(p.y)*.65,.55,2.);
  float outline=max(max(top-p.y,p.y-bottom),abs(p.x)-18.5*width);
  float tint=maskEdge(abs(p.y-bottom-1.)-1.6,2.)*shape;
  skin=mix(skin,vec3(.85,.28,.23),.28*tint);
  vec3 inner=mix(vec3(.20,.031,.034),vec3(.79,.235,.21),smoothstep(.20,.73,(p.y-top)/max(1.,bottom-top)));
  float teeth=maskEdge(p.y-top-jaw*3.3,aa)*smoothstep(.4,.84,jaw)*shape;
  inner=mix(inner,vec3(1.,.86,.78),teeth);
  vec3 line=mix(vec3(.17,.032,.029),inner,maskEdge(outline+1.15,aa));
  return mix(skin,line,maskEdge(outline-.68,aa));
}
`;

export function expressionFor(head) {
  const values = new T.Vector3(0, 0, 1);
  const feeling={value:0};
  const blink = createBlink();
  const material = head.getObjectByName('Face').material;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.expression = { value: values };
    shader.uniforms.mood=feeling;
    shader.vertexShader =
      'varying vec3 vFace;\nvarying float vFacing;\nuniform vec3 expression;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vFacing = (normalMatrix*normal).z;
        vFace = vec3(position.x*1000.+440.,260.-position.y*1000.,position.z);
        float chin = smoothstep(217.,258.,vFace.y)*smoothstep(.035,.10,position.z);
        transformed.y -= .006*expression.y*chin;
        transformed.z -= .002*expression.y*chin;
      `,
      );
    shader.fragmentShader =
      faceShader +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      if(vFace.z>.055) {
        if (expression.x>.001 && abs(vFace.y-173.)<24.) {
          diffuseColor.rgb=eyelid(diffuseColor.rgb,vFace.xy,vFace.x<436. ? -1. : 1.,expression.x);
        }
        if (abs(vFace.x-442.)<29. && abs(vFace.y-229.)<19.) {
          diffuseColor.rgb=lips(diffuseColor.rgb,vFace.xy,expression.y,expression.z);
        }
      }
      float edge = smoothstep(.015,.22,abs(vFacing));
      diffuseColor.rgb=mix(vec3(.104,.025,.032),diffuseColor.rgb,.22+.78*edge);
    `,
      );
  };
  return (time, dt, sleepy=0, mood=0) => {
    feeling.value=T.MathUtils.damp(feeling.value,mood,6,dt);
    const [opening, width] = voiceShape();
    values.x = Math.max(sleepy,blink(time));
    values.y = T.MathUtils.damp(values.y, opening, opening > values.y ? 38 : 29, dt);
    values.z = T.MathUtils.damp(values.z, width, 24, dt);
    return values.y;
  };
}
