# Phase Status

- Phase 0 ✅ audit · Phase 0.1 ✅ baseline मंजूर (2026-12-19)
- Phase 1: foundation main वर push (merge-migration), backup branches exact
  SHA वर जपले, vendor/datasets अबाधित, live site बदललेली नाही
  (`ef2bb65`). उरलेले 15 obsolete legacy files main वर तसेच ठेवले
  (मालक निर्णय 2026-12-19) — production build allowlist
  (`index.html`, `src/`, `vendor/`) मुळे ते build मध्ये येत नाहीत;
  build स्वतः leak तपासून fail होतो, unit test नेही पडताळले.
- CI: `.github/workflows/ci.yml` प्रत्येक push वर; deploy फक्त manual
  `workflow_dispatch` + DEPLOY confirmation. अपूर्ण app प्रकाशित नाही.
- पुढील: CI green पडताळणी → Phase 2 (premium UI, import, preview).
