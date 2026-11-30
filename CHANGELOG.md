# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- CLI reads semicolon and tab separated files: the separator is auto-detected from the first line (`,`, `;` or tab, ignoring quoted text), `.tsv` files are read as tab separated, and `-d, --delimiter` (`comma`, `semicolon`, `tab`, `pipe` or one character) sets it explicitly. The output uses the same separator. Previously a semicolon separated export was treated as plain text and every row was reported invalid.
- `isSameNumber(a, b, options?)` tells whether two inputs are the same number regardless of how each is written (local, `+880`, `00880`, Bangla digits, separators, lost leading zero); invalid input never matches.
- `toSmsLink(number, body?)` builds an RFC 5724 `sms:` URI in E.164 form with an optional URL-encoded message body.
- Contributor community files: `CODE_OF_CONDUCT.md`, issue templates and a pull request template.
- CLI `--json` flag outputs a JSON array of objects instead of CSV.
- `toWhatsAppLink(number, text?)` builds a `https://wa.me/` click-to-chat link with an optional pre-filled message.
- `toTelLink(number)` builds an E.164 `tel:` URI.
- `findNumbers(text)` locates every valid number inside free text and returns its position (`start`, `end`, `line`, `column`), the raw match and the parsed `PhoneInfo`.
- `extractNumbers(text)` returns the numbers found in free text as a clean, de-duplicated list in any format style.
- CLI `--extract` mode lists every number found in a free-text file (chat export, email, HTML) with line and column; works with `--format`, `--dedupe`, `--allow`, `--mask`, `--json` and `--summary`.
- `formatAsYouType(value, options?)` formats a partially typed number for input fields (`017123` -> `01712-3`, `+88017123` -> `+880 1712-3`), keeps Bangla digits, and reports `operator`, `category`, `areaCode`, `complete`, `possible`, `remaining` and `e164` as soon as they are known. Options: `style`, `digits`, `allowMissingLeadingZero` and `cursor` (maps the caret into the formatted value).
- `AsYouType` class: stateful wrapper with `input()`, `backspace()`, `reset()`, `raw` and `result`.

## [1.0.0] - 2026-03-30

### Added
- `parse`, `isValid`, `normalize`, `getOperator`, `getCategory` and `format` for Bangladeshi numbers.
- Input tolerance: local, `+880`, `880`, `00880`, separators, Bangla digits, lost leading zero, extra trunk zero.
- Operator detection by prefix (Grameenphone, Banglalink, Robi including the former Airtel `016`, Teletalk).
- Separate `landline` (city area codes) and `shortcode` (`999`, `16xxx` hotlines and friends) categories.
- Detailed machine-readable error codes with English and Bangla messages, plus warnings for silent fixes.
- `toEnglishDigits` and `toBanglaDigits`.
- `mask` and `redact` helpers.
- Bulk validation with de-duplication and statistics (`validateBulk`, `cleanList`).
- Form helpers: `phoneSchema` (Standard Schema compatible), `rhfRule`, `antdRule`, `yupTest`, `MOBILE_INPUT_PATTERN`.
- `bd-phone` command line tool that cleans CSV or plain text files.
- ESM and CommonJS builds with TypeScript declarations. No runtime dependencies.
