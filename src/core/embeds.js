import { EmbedBuilder } from 'discord.js';

export const BRAND = {
  name: "NEXT'S ERA",
  color: 0x8b5cf6, // neon purple
  accent: 0x3b82f6, // neon blue
  success: 0x22c55e,
  warning: 0xf59e0b,
  danger: 0xef4444,
  neutral: 0x64748b,
};

export function brandEmbed({ title, description, color = BRAND.color, fields, footer, thumbnail, image, timestamp = true } = {}) {
  const embed = new EmbedBuilder().setColor(color);
  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  if (fields?.length) embed.addFields(fields);
  if (footer) embed.setFooter({ text: footer });
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (image) embed.setImage(image);
  if (timestamp) embed.setTimestamp();
  return embed;
}

export function successEmbed(title, description) {
  return brandEmbed({ title, description, color: BRAND.success });
}

export function errorEmbed(title, description) {
  return brandEmbed({ title, description, color: BRAND.danger });
}

export function warningEmbed(title, description) {
  return brandEmbed({ title, description, color: BRAND.warning });
}

export function infoEmbed(title, description) {
  return brandEmbed({ title, description, color: BRAND.accent });
}
