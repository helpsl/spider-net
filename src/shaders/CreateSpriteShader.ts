import CreateShaderProgram from "../utils/CreateShaderProgram";
import vs from './mono.vs.glsl?raw';
import fs from './mono.fs.glsl?raw';
import GetUniformLocation from "../utils/GetUniformLocation";

interface AlbedoTexture { AlbedoTexture: true }
interface AlbedoTextureArray { AlbedoTextureArray: true }
interface ModelMatUniform { ModelMatUniform: true }

type ShaderToggles =
  (AlbedoTexture | AlbedoTextureArray | Record<string, never>) &
  (ModelMatUniform | Record<string, never>);

export default function CreateSpriteShader<Uniforms extends ShaderToggles>(gl: WebGL2RenderingContext, toggles: Uniforms) {
  const cache = new Map<number, {
    program: WebGLProgram;
    uniforms: { Color: WebGLUniformLocation } & (Uniforms extends ModelMatUniform ? {
      ModelMat: WebGLUniformLocation
    } : Record<string, never>) &
    (Uniforms extends AlbedoTextureArray ? {
      AlbedoLayer: WebGLUniformLocation;
      AlbedoTextureArray: WebGLUniformLocation;
      AlbedoTextureOffset: WebGLUniformLocation;
      AlbedoTextureScale: WebGLUniformLocation;
    } : Record<string, never>) &
    (Uniforms extends AlbedoTexture ? {
      AlbedoTexture: WebGLUniformLocation;
    } : Record<string, never>);
  }>();

  return (nViews = 1) => {
    return cache.get(nViews) ?? (() => {
      let vsMod = vs;
      let fsMod = fs;

      if ("AlbedoTextureArray" in toggles) {
        vsMod = vsMod.replace("#define ALBEDO_TEXTURE_ARRAY 0", "#define ALBEDO_TEXTURE_ARRAY 1");
        fsMod = fsMod.replace("#define ALBEDO_TEXTURE_ARRAY 0", "#define ALBEDO_TEXTURE_ARRAY 1");
      } else if ("AlbedoTexture" in toggles) {
        vsMod = vsMod.replace("#define ALBEDO_TEXTURE 0", "#define ALBEDO_TEXTURE 1");
        fsMod = fsMod.replace("#define ALBEDO_TEXTURE 0", "#define ALBEDO_TEXTURE 1");
      }

      const program = CreateShaderProgram(gl, vsMod, fsMod);

      const locations: [string, WebGLUniformLocation][] = [];
      if ("AlbedoTextureArray" in toggles) {
        locations.push(["AlbedoLayer", GetUniformLocation(gl, program, "layer")]);
        locations.push(["AlbedoTextureArray", GetUniformLocation(gl, program, "tex0")]);
        locations.push(["AlbedoTextureOffset", GetUniformLocation(gl, program, "texOffset")]);
        locations.push(["AlbedoTextureScale", GetUniformLocation(gl, program, "texScale")]);
      }
      else if ("AlbedoTexture" in toggles) {
        locations.push(["AlbedoTexture", GetUniformLocation(gl, program, "tex0")]);
      }
      if ("ModelMatUniform" in toggles)
        locations.push(["ModelMat", GetUniformLocation(gl, program, "u_matrix")]);
      locations.push(["Color", GetUniformLocation(gl, program, "u_color")]);

      type Entry = typeof cache extends Map<number, infer I> ? I : never;
      const result: Entry = {
        program,
        uniforms: Object.fromEntries(locations) as Entry['uniforms']
      };
      cache.set(nViews, result);
      return result;
    })();
  };
}
