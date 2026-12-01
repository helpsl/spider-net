#version 300 es
#define ALBEDO_TEXTURE 0
#define ALBEDO_TEXTURE_ARRAY 0
precision highp float;
precision highp sampler2DArray;

in vec2 v_texcoord;

#if ALBEDO_TEXTURE_ARRAY
uniform sampler2DArray tex0;
uniform float layer;
uniform vec2 texOffset;
uniform vec2 texScale;
#elif ALBEDO_TEXTURE
uniform sampler2D tex0;
#endif

// Tint, premultiplied by its alpha. Textures are premultiplied too.
uniform vec4 u_color;

out vec4 outColor;

void main() {
  vec4 texel = vec4(1.0);

  #if ALBEDO_TEXTURE_ARRAY
    texel = texture(tex0, vec3(texOffset + texScale * v_texcoord, layer));
  #elif ALBEDO_TEXTURE
    texel = texture(tex0, v_texcoord);
  #endif

  outColor = texel * u_color;
}
