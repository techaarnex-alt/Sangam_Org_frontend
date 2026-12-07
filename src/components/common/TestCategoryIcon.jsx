import React from 'react';
import {
  LuActivity,
  LuBug,
  LuCircleDot,
  LuClipboardPlus,
  LuDroplet,
  LuFlaskConical,
  LuLayers,
  LuLayoutGrid,
  LuMicroscope,
  LuShieldPlus,
} from 'react-icons/lu';

const categoryIcons = {
  all: LuLayoutGrid,
  biochemistry: LuFlaskConical,
  endocrinology: LuActivity,
  hormones: LuActivity,
  haematology: LuDroplet,
  coagulation: LuDroplet,
  immunohaematology: LuDroplet,
  diabetes: LuDroplet,
  immunology: LuShieldPlus,
  serology: LuShieldPlus,
  allergy: LuShieldPlus,
  vitamins: LuFlaskConical,
  'clinical pathology': LuClipboardPlus,
  microbiology: LuBug,
  cytology: LuCircleDot,
  histopathology: LuMicroscope,
  'tumour markers': LuMicroscope,
  'cardiac markers': LuActivity,
  'molecular diagnostics': LuMicroscope,
  genetics: LuMicroscope,
  'laboratory services': LuFlaskConical,
  profiles: LuLayers,
};

export default function TestCategoryIcon({ category, className }) {
  const Icon = categoryIcons[String(category || '').trim().toLowerCase()] || LuLayers;
  return <Icon className={className} size={16} aria-hidden="true" />;
}
