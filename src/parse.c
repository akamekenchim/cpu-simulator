#include "parse.h"
#include "disasm.h"
#include <inttypes.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>

/*
 * Port of the former TypeScript assembler (web/ui/src/engine/asm.ts, removed; see git history).
 * "asm.ts" in comments below refers to that file. Messages are kept byte-for-byte identical
 * to it because the UI and web/ui/tests/engine.test.ts match on them.
 *
 * The parser never modifies the line it is looking at: every piece of text is a Span
 * (pointer + length) into a per-line buffer, so error messages can always quote the
 * original operand text exactly as the student wrote it (after lowercasing).
 */

#if defined(__GNUC__)
#define PRINTF_LIKE(fmt_idx, arg_idx) __attribute__((format(printf, fmt_idx, arg_idx)))
#else
#define PRINTF_LIKE(fmt_idx, arg_idx)
#endif

#define SEMICOLON_MSG "Dùng # để viết chú thích (GNU as). Trong GAS, ';' dùng để ngăn cách lệnh, công cụ này chưa hỗ trợ"

// ---------------- text slices ----------------

/** A non-owning slice of text. p: first char, n: length (not NUL-terminated). */
typedef struct {
    const char *p;
    int         n;
} Span;

// Same set as JS `\s` for ASCII. Unicode spaces are mapped to ' ' when a line is loaded.
static bool is_ws(char c) {
    return c == ' ' || c == '\t' || c == '\n' || c == '\v' || c == '\f' || c == '\r';
}

static bool is_sign(char c) {
    return c == '+' || c == '-';
}

// First char of an identifier: [a-z_.$]
static bool is_ident_start(char c) {
    return (c >= 'a' && c <= 'z') || c == '_' || c == '.' || c == '$';
}

// Following chars of an identifier: [\w.$] = [A-Za-z0-9_.$]
static bool is_ident_char(char c) {
    return is_ident_start(c) || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
}

static Span span_trim(Span s) {
    while(s.n > 0 && is_ws(s.p[0])){
        s.p++;
        s.n--;
    }
    while(s.n > 0 && is_ws(s.p[s.n - 1])){
        s.n--;
    }
    return s;
}

// Suffix of s starting at index i (i <= s.n).
static Span span_from(Span s, int i) {
    return (Span){ s.p + i, s.n - i };
}

static bool span_is(Span s, const char *lit) {
    size_t n = strlen(lit);
    return (size_t)s.n == n && memcmp(s.p, lit, n) == 0;
}

// Index of the first ch in s, or -1.
static int span_find(Span s, char ch) {
    for(int i = 0; i < s.n; i++){
        if(s.p[i] == ch){
            return i;
        }
    }
    return -1;
}

// Index of the first whitespace in s, or -1 (JS `s.search(/\s/)`).
static int span_find_ws(Span s) {
    for(int i = 0; i < s.n; i++){
        if(is_ws(s.p[i])){
            return i;
        }
    }
    return -1;
}

static bool is_ident(Span s) {
    if(s.n == 0 || !is_ident_start(s.p[0])){
        return false;
    }
    for(int i = 1; i < s.n; i++){
        if(!is_ident_char(s.p[i])){
            return false;
        }
    }
    return true;
}

// ---------------- error messages ----------------

// snprintf may cut a message in the middle of a multi-byte UTF-8 character (Vietnamese text or
// quoted student input). Drop that partial character so JS always receives valid UTF-8.
static void utf8_fix_tail(char *s) {
    int n = (int)strlen(s);
    int i = n;
    while(i > 0 && ((unsigned char)s[i - 1] & 0xC0) == 0x80){
        i--;
    }
    if(i == 0){
        return;
    }
    unsigned char lead = (unsigned char)s[i - 1];
    int need = 1;
    if((lead & 0xE0) == 0xC0)      need = 2;
    else if((lead & 0xF0) == 0xE0) need = 3;
    else if((lead & 0xF8) == 0xF0) need = 4;
    if(n - (i - 1) < need){
        s[i - 1] = '\0';
    }
}

// Formats a message into err (ASM_MSG_LEN bytes) and returns false, so a failing check
// can be written as `return fail(err, ...);`.
static bool fail(char *err, const char *fmt, ...) PRINTF_LIKE(2, 3);
static bool fail(char *err, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(err, ASM_MSG_LEN, fmt, ap);
    va_end(ap);
    utf8_fix_tail(err);
    return false;
}

// Inserts an error keeping errors[] sorted by line, stable (equal lines keep insertion order).
// When full, the error with the highest line is dropped, so errors[] always holds the first
// ASM_MAX_ERRORS entries of the fully sorted list (what the student should fix first).
static void push_error(AsmProgram *out, int line, const char *msg) {
    int pos = out->error_count;
    while(pos > 0 && out->errors[pos - 1].line > line){
        pos--;
    }
    if(pos >= ASM_MAX_ERRORS){
        return;
    }
    int last = out->error_count < ASM_MAX_ERRORS ? out->error_count : ASM_MAX_ERRORS - 1;
    for(int i = last; i > pos; i--){
        out->errors[i] = out->errors[i - 1];
    }
    out->errors[pos].line = line;
    snprintf(out->errors[pos].msg, ASM_MSG_LEN, "%s", msg);
    if(out->error_count < ASM_MAX_ERRORS){
        out->error_count++;
    }
}

static void add_error(AsmProgram *out, int line, const char *fmt, ...) PRINTF_LIKE(3, 4);
static void add_error(AsmProgram *out, int line, const char *fmt, ...) {
    char msg[ASM_MSG_LEN];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(msg, sizeof msg, fmt, ap);
    va_end(ap);
    utf8_fix_tail(msg);
    push_error(out, line, msg);
}

// ---------------- numbers ----------------

/**
 * A literal as written: sign + magnitude.
 * neg: written with a leading '-'
 * big: magnitude does not fit in uint64 (>= 2^64)
 * mag: magnitude modulo 2^64 (exact when !big)
 */
typedef struct {
    bool     neg;
    bool     big;
    uint64_t mag;
} Num;

static int digit_value(char c) {
    if(c >= '0' && c <= '9') return c - '0';
    if(c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
}

// Digits of s in the given base, '_' ignored. Needs at least one real digit
// (JS: BigInt('0x') throws, so "0x_" is not a number there either).
static bool parse_digits(Span s, int base, Num *out) {
    uint64_t v = 0;
    bool big = false, any = false;
    for(int i = 0; i < s.n; i++){
        if(s.p[i] == '_'){
            continue;
        }
        int d = digit_value(s.p[i]);
        if(d < 0 || d >= base){
            return false;
        }
        if(v > (UINT64_MAX - (uint64_t)d) / (uint64_t)base){
            big = true;
        }
        v = v * (uint64_t)base + (uint64_t)d;   // wraps mod 2^64 once big, on purpose
        any = true;
    }
    if(!any){
        return false;
    }
    out->big = big;
    out->mag = v;
    return true;
}

// parseNumber(): trim, optional '-'/'+' (then trim again), then 0x.. / 0b.. / decimal.
static bool parse_number(Span text, Num *out) {
    Span t = span_trim(text);
    bool neg = false;
    if(t.n > 0 && t.p[0] == '-'){
        neg = true;
        t = span_trim(span_from(t, 1));
    }
    else if(t.n > 0 && t.p[0] == '+'){
        t = span_trim(span_from(t, 1));
    }
    Num v = { 0 };
    bool ok;
    // "0x"/"0b" with nothing valid after them can never be decimal either ('x'/'b'), so
    // returning the prefixed result directly matches the regex chain in asm.ts.
    if(t.n > 2 && t.p[0] == '0' && t.p[1] == 'x'){
        ok = parse_digits(span_from(t, 2), 16, &v);
    }
    else if(t.n > 2 && t.p[0] == '0' && t.p[1] == 'b'){
        ok = parse_digits(span_from(t, 2), 2, &v);
    }
    else if(t.n > 0 && t.p[0] >= '0' && t.p[0] <= '9'){
        ok = parse_digits(t, 10, &v);
    }
    else{
        ok = false;
    }
    if(!ok){
        return false;
    }
    v.neg = neg;
    *out = v;
    return true;
}

// fitsImm(): -2^(bits-1) <= v < 2^bits (signed and unsigned spellings both accepted).
static bool num_fits(const Num *v, int bits) {
    if(v->big){
        return false;
    }
    if(v->neg){
        return v->mag <= (1ULL << (bits - 1));
    }
    if(bits == 64){
        return true;
    }
    return v->mag < (1ULL << bits);
}

// Two's complement value modulo 2^64 (JS: BigInt.asUintN(64, v)).
static int64_t num_to_i64(const Num *v) {
    uint64_t u = v->neg ? (uint64_t)0 - v->mag : v->mag;
    return (int64_t)u;
}

// Signed decimal like BigInt.toString(). A value past uint64 cannot be printed without a
// bignum, so the literal is echoed instead (whitespace removed).
static void num_format(const Num *v, Span text, char *buf, size_t n) {
    if(v->big){
        size_t k = 0;
        for(int i = 0; i < text.n && k + 1 < n; i++){
            if(!is_ws(text.p[i])){
                buf[k++] = text.p[i];
            }
        }
        buf[k] = '\0';
        return;
    }
    if(v->neg && v->mag != 0){
        snprintf(buf, n, "-%" PRIu64, v->mag);
    }
    else{
        snprintf(buf, n, "%" PRIu64, v->mag);
    }
}

// ---------------- registers ----------------

// Register table comes from reg_name() so the parser and the disassembler can never disagree.
static bool find_reg(Span name, Reg *reg, int *bits) {
    static const int widths[] = { 64, 32, 16, 8 };
    for(int r = 0; r < REG_COUNT; r++){
        for(int w = 0; w < 4; w++){
            const char *s = reg_name((Reg)r, widths[w]);
            if(s != NULL && span_is(name, s)){
                *reg = (Reg)r;
                *bits = widths[w];
                return true;
            }
        }
    }
    return false;
}

// ---------------- operands ----------------

typedef enum { RAW_REG, RAW_IMM, RAW_MEM, RAW_LABEL } RawKind;

/**
 * Operand before its memory size is known (it may be inferred from the other operand).
 * kind: what was written
 * bits: RAW_REG/RAW_MEM width; 0 = unknown (memory without byte/word/dword/qword)
 * reg:  RAW_REG register
 * num:  RAW_IMM value
 * text: RAW_IMM literal text / RAW_LABEL name
 * mem:  RAW_MEM address
 */
typedef struct {
    RawKind kind;
    int     bits;
    Reg     reg;
    Num     num;
    Span    text;
    MemRef  mem;
} RawOperand;

// Scale written next to a register must be 1/2/4/8.
static bool scale_ok(const Num *v) {
    return !v->big && (v->mag == 1 || v->mag == 2 || v->mag == 4 || v->mag == 8);
}

// Text between '[' and ']': terms "base", "index*scale", "scale*index" and numbers,
// joined by '+'/'-'. Whitespace is ignored.
static bool parse_mem(Span inner, MemRef *out, char *err) {
    char s[ASM_LINE_LEN];
    int n = 0;
    for(int i = 0; i < inner.n && n < ASM_LINE_LEN - 1; i++){
        if(!is_ws(inner.p[i])){
            s[n++] = inner.p[i];
        }
    }
    if(n == 0){
        return fail(err, "Địa chỉ bộ nhớ rỗng []");
    }

    // Whole-string shape check first (asm.ts: `terms.join('') !== s`): every sign must be
    // followed by a non-sign char, so "rbp--8", "rbp-" and "+" are rejected before any term.
    for(int i = 0; i < n; ){
        if(is_sign(s[i])){
            i++;
        }
        if(i >= n || is_sign(s[i])){
            return fail(err, "Địa chỉ không hợp lệ [%.*s]", inner.n, inner.p);
        }
        while(i < n && !is_sign(s[i])){
            i++;
        }
    }

    MemRef m = { 0 };
    int scale_val = 1;
    // Exact sum of all numeric terms; checked against int64 only at the end, like the bigint in asm.ts.
    __int128 disp = 0;
    bool disp_big = false;

    for(int i = 0; i < n; ){
        bool neg = false;
        if(is_sign(s[i])){
            neg = (s[i] == '-');
            i++;
        }
        int start = i;
        while(i < n && !is_sign(s[i])){
            i++;
        }
        Span t = { s + start, i - start };

        Num v;
        if(parse_number(t, &v)){
            if(v.big){
                disp_big = true;
            }
            else if(neg){
                disp -= (__int128)v.mag;
            }
            else{
                disp += (__int128)v.mag;
            }
            continue;
        }

        // reg, reg*scale, scale*reg
        Span reg_text = t;
        Num scale = { .mag = 1 };
        bool explicit_scale = false;
        int star = span_find(t, '*');
        if(star >= 0){
            Span a = { t.p, star };
            Span b = span_from(t, star + 1);
            if(span_find(b, '*') >= 0){
                return fail(err, "'%.*s' không hợp lệ", t.n, t.p);
            }
            explicit_scale = true;
            if(parse_number(b, &scale)){
                reg_text = a;
            }
            else if(parse_number(a, &scale)){
                reg_text = b;
            }
            else{
                return fail(err, "'%.*s' không hợp lệ (dạng đúng: reg*scale)", t.n, t.p);
            }
        }

        Reg r;
        int bits;
        if(!find_reg(reg_text, &r, &bits)){
            return fail(err, "'%.*s' không phải thanh ghi", reg_text.n, reg_text.p);
        }
        if(bits != 64){
            return fail(err, "Thanh ghi trong địa chỉ phải 64-bit (dùng %s, không dùng %.*s)",
                        reg_name(r, 64), reg_text.n, reg_text.p);
        }
        if(neg){
            return fail(err, "Không được trừ thanh ghi trong địa chỉ ('-%.*s')", t.n, t.p);
        }
        if(!scale_ok(&scale)){
            char num[64];
            num_format(&scale, t, num, sizeof num);
            return fail(err, "scale phải là 1, 2, 4 hoặc 8 (đang là %s)", num);
        }
        // A bare register fills base first; an explicit "*scale" always means index.
        if(!explicit_scale && !m.has_base){
            m.has_base = true;
            m.base = r;
            continue;
        }
        if(m.has_index){
            return fail(err, "Địa chỉ chỉ có tối đa 1 base + 1 index");
        }
        if(r == RSP){
            return fail(err, "rsp không được làm index");
        }
        m.has_index = true;
        m.index = r;
        scale_val = (int)scale.mag;
    }

    const __int128 lim = (__int128)1 << 63;
    if(disp_big || disp < -lim || disp >= lim){
        return fail(err, "Độ dời (disp) vượt 64-bit");
    }
    m.disp = (int64_t)disp;
    // tests/helpers.h leaves scale = 0 when there is no index; ea_calc ignores it then.
    m.scale = m.has_index ? scale_val : 0;
    *out = m;
    return true;
}

// "byte"/"word"/"dword"/"qword" -> bits, 0 if not a size keyword.
static int size_keyword(Span w) {
    if(span_is(w, "byte"))  return 8;
    if(span_is(w, "word"))  return 16;
    if(span_is(w, "dword")) return 32;
    if(span_is(w, "qword")) return 64;
    return 0;
}

// One operand: [size [ptr]] [address], register, number, or a label name.
static bool parse_operand(Span text, RawOperand *o, char *err) {
    Span t = span_trim(text);
    memset(o, 0, sizeof *o);
    if(t.n == 0){
        return fail(err, "Thiếu toán hạng");
    }

    int br = span_find(t, '[');
    if(br >= 0){
        if(t.p[t.n - 1] != ']'){
            return fail(err, "Thiếu ']' trong '%.*s'", t.n, t.p);
        }
        // Prefix words before '[' (JS: trim().split(/\s+/).filter(Boolean)); only 3 are needed.
        Span pre = span_trim((Span){ t.p, br });
        Span words[3];
        int count = 0;
        for(int i = 0; i < pre.n; ){
            while(i < pre.n && is_ws(pre.p[i])){
                i++;
            }
            int start = i;
            while(i < pre.n && !is_ws(pre.p[i])){
                i++;
            }
            if(i > start){
                if(count < 3){
                    words[count] = (Span){ pre.p + start, i - start };
                }
                count++;
            }
        }
        if(count > 0){
            o->bits = size_keyword(words[0]);
            if(o->bits == 0){
                return fail(err, "'%.*s' không phải kích thước (byte/word/dword/qword)", words[0].n, words[0].p);
            }
            if(count > 2 || (count == 2 && !span_is(words[1], "ptr"))){
                return fail(err, "Tiền tố không hợp lệ '%.*s'", pre.n, pre.p);
            }
        }
        o->kind = RAW_MEM;
        return parse_mem((Span){ t.p + br + 1, t.n - br - 2 }, &o->mem, err);
    }

    if(find_reg(t, &o->reg, &o->bits)){
        o->kind = RAW_REG;
        return true;
    }
    if(parse_number(t, &o->num)){
        o->kind = RAW_IMM;
        o->text = t;
        return true;
    }
    if(is_ident(t)){
        o->kind = RAW_LABEL;
        o->text = t;
        return true;
    }
    return fail(err, "Không hiểu toán hạng '%.*s'", t.n, t.p);
}

// Width of a register/memory operand, 0 for imm/label or memory of unknown size.
static int bits_of(const RawOperand *o) {
    if(o->kind == RAW_REG || o->kind == RAW_MEM){
        return o->bits;
    }
    return 0;
}

static Operand reg_operand(Reg r, int bits) {
    Operand o;
    memset(&o, 0, sizeof o);
    o.kind = OPND_REG;
    o.bits = bits;
    o.reg = r;
    return o;
}

// Immediates carry bits = 0, exactly like I() in tests/helpers.h.
static Operand imm_operand(int64_t v) {
    Operand o;
    memset(&o, 0, sizeof o);
    o.kind = OPND_IMM;
    o.imm = v;
    return o;
}

static Operand mem_operand(int bits, const MemRef *m) {
    Operand o;
    memset(&o, 0, sizeof o);
    o.kind = OPND_MEM;
    o.bits = bits;
    o.mem = *m;
    return o;
}

// RawOperand -> Operand. `bits` is the size inferred from the other operand (0 = none).
static bool finalize(const RawOperand *o, int bits, Operand *out, char *err) {
    switch(o->kind){
        case RAW_LABEL:
            return fail(err, "Label '%.*s' chỉ dùng được cho jmp/jcc", o->text.n, o->text.p);
        case RAW_MEM: {
            int b = o->bits != 0 ? o->bits : bits;
            if(b == 0){
                return fail(err, "Không rõ kích thước bộ nhớ: thêm byte/word/dword/qword trước [...]");
            }
            *out = mem_operand(b, &o->mem);
            return true;
        }
        case RAW_REG:
            *out = reg_operand(o->reg, o->bits);
            return true;
        default:
            *out = imm_operand(num_to_i64(&o->num));
            return true;
    }
}

// twoOps(): checks + size inference for mov/add/sub/cmp/imul. op = mnemonic for messages.
static bool two_ops(Span op, const RawOperand *d, const RawOperand *s, Inst *in, char *err) {
    if(d->kind == RAW_IMM || d->kind == RAW_LABEL){
        return fail(err, "'%.*s' không phải là thanh ghi hay bộ nhớ dùng được cho toán hạng đích của %.*s", d->text.n, d->text.p, op.n, op.p);
    }
    if(d->kind == RAW_MEM && s->kind == RAW_MEM){
        return fail(err, "%.*s không cho phép cả hai toán hạng đều là bộ nhớ", op.n, op.p);
    }
    if(span_is(op, "imul") && d->kind != RAW_REG){
        return fail(err, "imul (2 toán hạng): đích phải là thanh ghi");
    }
    int db = bits_of(d), sb = bits_of(s);
    if(db != 0 && sb != 0 && db != sb){
        return fail(err, "Kích thước không khớp: %d-bit và %d-bit", db, sb);
    }
    int bits = db != 0 ? db : sb;
    if(!finalize(d, bits, &in->dst, err)){
        return false;
    }
    if(!finalize(s, bits, &in->src, err)){
        return false;
    }
    if(s->kind == RAW_IMM && !num_fits(&s->num, in->dst.bits)){
        char num[64];
        num_format(&s->num, s->text, num, sizeof num);
        return fail(err, "Hằng số %s không vừa %d-bit", num, in->dst.bits);
    }
    return true;
}

// ---------------- instructions ----------------

static const struct {
    const char *name;
    Cond        cc;
} JCC_TABLE[] = {
    { "je", CC_E },    { "jz", CC_E },    { "jne", CC_NE },  { "jnz", CC_NE },
    { "jb", CC_B },    { "jc", CC_B },    { "jnae", CC_B },  { "jae", CC_AE },
    { "jnb", CC_AE },  { "jnc", CC_AE },  { "jbe", CC_BE },  { "jna", CC_BE },
    { "ja", CC_A },    { "jnbe", CC_A },  { "jl", CC_L },    { "jnge", CC_L },
    { "jge", CC_GE },  { "jnl", CC_GE },  { "jle", CC_LE },  { "jng", CC_LE },
    { "jg", CC_G },    { "jnle", CC_G },
};

static bool find_jcc(Span mnem, Cond *cc) {
    for(size_t i = 0; i < sizeof JCC_TABLE / sizeof JCC_TABLE[0]; i++){
        if(span_is(mnem, JCC_TABLE[i].name)){
            *cc = JCC_TABLE[i].cc;
            return true;
        }
    }
    return false;
}

static int find_label(const AsmProgram *p, Span name) {
    for(int i = 0; i < p->label_count; i++){
        if(span_is(name, p->labels[i].name)){
            return i;
        }
    }
    return -1;
}

/**
 * Operand list of one instruction (JS: rest.split(',').map(trim); empty rest = no operands).
 * count: total number of operands written
 * op:    the first two of them (enough for every supported instruction)
 */
typedef struct {
    int  count;
    Span op[2];
} OpList;

static OpList split_operands(Span rest) {
    OpList l = { 0 };
    rest = span_trim(rest);
    if(rest.n == 0){
        return l;
    }
    int start = 0;
    for(int i = 0; i <= rest.n; i++){
        if(i == rest.n || rest.p[i] == ','){
            if(l.count < 2){
                l.op[l.count] = span_trim((Span){ rest.p + start, i - start });
            }
            l.count++;
            start = i + 1;
        }
    }
    return l;
}

// need(n) in asm.ts.
static bool need_ops(Span mnem, const OpList *ops, int n, char *err) {
    if(ops->count != n){
        return fail(err, "%.*s cần %d toán hạng (đang có %d)", mnem.n, mnem.p, n, ops->count);
    }
    return true;
}

// Parses one instruction line (labels already removed, not a directive) into *in.
static bool parse_inst(const AsmProgram *p, Span body, Inst *in, char *err) {
    int sp = span_find_ws(body);
    Span mnem = sp < 0 ? body : (Span){ body.p, sp };
    Span rest = sp < 0 ? (Span){ body.p + body.n, 0 } : span_trim(span_from(body, sp + 1));
    OpList ops = split_operands(rest);
    memset(in, 0, sizeof *in);

    Cond cc = CC_E;
    bool is_jcc = find_jcc(mnem, &cc);

    if(span_is(mnem, "hlt")){
        if(!need_ops(mnem, &ops, 0, err)){
            return false;
        }
        in->op = OP_HLT;
        return true;
    }

    if(span_is(mnem, "jmp") || is_jcc){
        if(!need_ops(mnem, &ops, 1, err)){
            return false;
        }
        RawOperand t;
        if(!parse_operand(ops.op[0], &t, err)){
            return false;
        }
        int64_t target;
        if(t.kind == RAW_LABEL){
            int li = find_label(p, t.text);
            if(li < 0){
                return fail(err, "Không tìm thấy label '%.*s'", t.text.n, t.text.p);
            }
            target = (int64_t)p->labels[li].target;
        }
        else if(t.kind == RAW_IMM){
            target = num_to_i64(&t.num);   // a number is an instruction index (helpers jmp(n))
        }
        else{
            return fail(err, "%.*s chỉ nhận label hoặc chỉ số lệnh", mnem.n, mnem.p);
        }
        in->op = is_jcc ? OP_JCC : OP_JMP;
        in->cond = is_jcc ? cc : CC_E;
        in->dst = imm_operand(target);
        return true;
    }

    static const struct {
        const char *name;
        Opcode      op;
    } TWO_OPS[] = {
        { "mov", OP_MOV }, { "add", OP_ADD }, { "sub", OP_SUB }, { "cmp", OP_CMP }, { "imul", OP_IMUL },
    };
    for(size_t i = 0; i < sizeof TWO_OPS / sizeof TWO_OPS[0]; i++){
        if(span_is(mnem, TWO_OPS[i].name)){
            RawOperand d, s;
            if(!need_ops(mnem, &ops, 2, err)){
                return false;
            }
            if(!parse_operand(ops.op[0], &d, err) || !parse_operand(ops.op[1], &s, err)){
                return false;
            }
            in->op = TWO_OPS[i].op;
            return two_ops(mnem, &d, &s, in, err);
        }
    }

    if(span_is(mnem, "movzx")){
        RawOperand d, s;
        if(!need_ops(mnem, &ops, 2, err)){
            return false;
        }
        if(!parse_operand(ops.op[0], &d, err) || !parse_operand(ops.op[1], &s, err)){
            return false;
        }
        if(d.kind != RAW_REG){
            return fail(err, "movzx: đích phải là thanh ghi");
        }
        if(s.kind != RAW_REG && s.kind != RAW_MEM){
            return fail(err, "movzx: nguồn phải là thanh ghi hoặc bộ nhớ");
        }
        if(s.kind == RAW_MEM && s.bits == 0){
            return fail(err, "movzx: cần ghi rõ byte/word trước [...]");
        }
        if(s.bits >= d.bits){
            return fail(err, "movzx: nguồn (%d-bit) phải nhỏ hơn đích (%d-bit)", s.bits, d.bits);
        }
        in->op = OP_MOVZX;
        in->dst = reg_operand(d.reg, d.bits);
        return finalize(&s, 0, &in->src, err);
    }

    if(span_is(mnem, "lea")){
        RawOperand d, s;
        if(!need_ops(mnem, &ops, 2, err)){
            return false;
        }
        if(!parse_operand(ops.op[0], &d, err) || !parse_operand(ops.op[1], &s, err)){
            return false;
        }
        if(d.kind != RAW_REG || d.bits == 8){
            return fail(err, "lea: đích phải là thanh ghi 16/32/64-bit");
        }
        if(s.kind != RAW_MEM){
            return fail(err, "lea: nguồn phải là địa chỉ [...]");
        }
        // lea never touches memory; its "size" is the destination width (any prefix is ignored).
        in->op = OP_LEA;
        in->dst = reg_operand(d.reg, d.bits);
        in->src = mem_operand(d.bits, &s.mem);
        return true;
    }

    return fail(err, "Lệnh '%.*s' chưa được hỗ trợ (có: mov, movzx, lea, add, sub, cmp, imul, jmp, jcc, hlt)",
                mnem.n, mnem.p);
}

// ---------------- lines ----------------

/**
 * Iterates source lines like JS `split(/\r?\n/)`: there is always at least one line and a
 * trailing "\n" produces a final empty line.
 * next: start of the line returned by the next call
 * done: no more lines
 */
typedef struct {
    const char *next;
    bool        done;
} LineIter;

static bool line_next(LineIter *it, const char **start, const char **end) {
    if(it->done){
        return false;
    }
    const char *s = it->next;
    const char *e = strchr(s, '\n');
    *start = s;
    if(e == NULL){
        *end = s + strlen(s);
        it->done = true;
        return true;
    }
    *end = (e > s && e[-1] == '\r') ? e - 1 : e;
    it->next = e + 1;
    return true;
}

typedef enum { LINE_OK, LINE_SEMICOLON, LINE_TOO_LONG } LineStatus;

/**
 * One source line prepared for both passes.
 * buf:    code part (before the first '#'), ASCII lowercased, Unicode spaces turned into ' '
 * rest:   trimmed part of buf not consumed yet (take_label() eats labels from its front)
 * status: LINE_OK, or why the whole line is skipped
 */
typedef struct {
    char       buf[ASM_LINE_LEN];
    Span       rest;
    LineStatus status;
} Line;

// Byte length of a UTF-8 sequence at p that JS `\s` / trim() treat as whitespace, else 0.
// Matters for code pasted from web pages (NBSP) or files saved with a BOM.
static int unicode_space_len(const unsigned char *p, const unsigned char *end) {
    long left = end - p;
    if(left >= 2 && p[0] == 0xC2 && p[1] == 0xA0) return 2;                       // U+00A0
    if(left < 3) return 0;
    if(p[0] == 0xE1 && p[1] == 0x9A && p[2] == 0x80) return 3;                    // U+1680
    if(p[0] == 0xE2 && p[1] == 0x80 && p[2] >= 0x80 && p[2] <= 0x8A) return 3;    // U+2000..200A
    if(p[0] == 0xE2 && p[1] == 0x80 && (p[2] == 0xA8 || p[2] == 0xA9)) return 3;  // U+2028, U+2029
    if(p[0] == 0xE2 && p[1] == 0x80 && p[2] == 0xAF) return 3;                    // U+202F
    if(p[0] == 0xE2 && p[1] == 0x81 && p[2] == 0x9F) return 3;                    // U+205F
    if(p[0] == 0xE3 && p[1] == 0x80 && p[2] == 0x80) return 3;                    // U+3000
    if(p[0] == 0xEF && p[1] == 0xBB && p[2] == 0xBF) return 3;                    // U+FEFF
    return 0;
}

// Shared first step of both passes: cut the comment, reject ';', copy + normalize.
static void scan_line(Line *ln, const char *start, const char *end) {
    const char *hash = memchr(start, '#', (size_t)(end - start));
    const char *code_end = hash != NULL ? hash : end;
    ln->buf[0] = '\0';
    ln->rest = (Span){ ln->buf, 0 };

    // ';' inside a comment is fine; in code it is the GAS statement separator.
    if(memchr(start, ';', (size_t)(code_end - start)) != NULL){
        ln->status = LINE_SEMICOLON;
        return;
    }
    int n = 0;
    const unsigned char *p = (const unsigned char *)start;
    const unsigned char *e = (const unsigned char *)code_end;
    while(p < e){
        char c;
        int k = unicode_space_len(p, e);
        if(k > 0){
            c = ' ';
            p += k;
        }
        else{
            c = (char)*p;
            if(c >= 'A' && c <= 'Z'){
                c = (char)(c - 'A' + 'a');
            }
            p++;
        }
        if(n >= ASM_LINE_LEN - 1){
            ln->status = LINE_TOO_LONG;
            return;
        }
        ln->buf[n++] = c;
    }
    ln->buf[n] = '\0';
    ln->rest = span_trim((Span){ ln->buf, n });
    ln->status = LINE_OK;
}

// Removes one leading "name:" (LABEL_RE = /^([a-z_.$][\w.$]*)\s*:/) from ln->rest.
static bool take_label(Line *ln, Span *name) {
    Span s = ln->rest;
    if(s.n == 0 || !is_ident_start(s.p[0])){
        return false;
    }
    int i = 1;
    while(i < s.n && is_ident_char(s.p[i])){
        i++;
    }
    int j = i;
    while(j < s.n && is_ws(s.p[j])){
        j++;
    }
    if(j >= s.n || s.p[j] != ':'){
        return false;
    }
    *name = (Span){ s.p, i };
    ln->rest = span_trim(span_from(s, j + 1));
    return true;
}

// Pass 1: registers a label pointing at the next instruction (index `target`).
static void define_label(AsmProgram *out, int line, Span name, uint64_t target) {
    Reg r;
    int bits;
    if(find_reg(name, &r, &bits)){
        add_error(out, line, "'%.*s' là tên thanh ghi, không dùng làm label", name.n, name.p);
        return;
    }
    if(find_label(out, name) >= 0){
        add_error(out, line, "Label '%.*s' bị định nghĩa lại", name.n, name.p);
        return;
    }
    if(name.n >= ASM_NAME_LEN){
        add_error(out, line, "Tên label '%.*s' quá dài (tối đa %d ký tự)", name.n, name.p, ASM_NAME_LEN - 1);
        return;
    }
    if(out->label_count >= ASM_MAX_LABELS){
        add_error(out, line, "Quá nhiều label (tối đa %d)", ASM_MAX_LABELS);
        return;
    }
    AsmLabel *l = &out->labels[out->label_count++];
    memcpy(l->name, name.p, (size_t)name.n);
    l->name[name.n] = '\0';
    l->target = target;
}

// Only these directives are accepted (and ignored) so gcc -S output can be pasted.
// s is lowercase + trimmed and starts with '.'.
static void check_directive(AsmProgram *out, int line, Span s) {
    int sp = span_find_ws(s);
    Span name = sp < 0 ? s : (Span){ s.p, sp };
    Span arg = sp < 0 ? (Span){ s.p + s.n, 0 } : span_trim(span_from(s, sp + 1));
    if(span_is(name, ".intel_syntax")){
        if(!span_is(arg, "noprefix")){
            add_error(out, line, "Chỉ hỗ trợ '.intel_syntax noprefix'");
        }
        return;
    }
    if(span_is(name, ".text") || span_is(name, ".globl") || span_is(name, ".global")){
        return;
    }
    add_error(out, line, "Directive '%.*s' chưa được hỗ trợ (chỉ bỏ qua .intel_syntax noprefix, .text, .globl)",
              name.n, name.p);
}

int asm_parse(const char *src, AsmProgram *out) {
    memset(out, 0, sizeof *out);
    if(src == NULL){
        src = "";
    }
    Line ln;
    const char *start, *end;
    Span name;

    // ---- pass 1: line-level errors, labels, directives; count instruction lines ----
    uint64_t inst_lines = 0;
    LineIter it = { src, false };
    for(int line_no = 1; line_next(&it, &start, &end); line_no++){
        scan_line(&ln, start, end);
        if(ln.status == LINE_SEMICOLON){
            add_error(out, line_no, "%s", SEMICOLON_MSG);
            continue;
        }
        if(ln.status == LINE_TOO_LONG){
            add_error(out, line_no, "Dòng quá dài (tối đa %d ký tự, không tính chú thích #)", ASM_LINE_LEN - 1);
            continue;
        }
        while(take_label(&ln, &name)){
            define_label(out, line_no, name, inst_lines);
        }
        if(ln.rest.n == 0){
            continue;
        }
        if(ln.rest.p[0] == '.'){
            check_directive(out, line_no, ln.rest);
            continue;
        }
        if(inst_lines == ASM_MAX_INST){
            add_error(out, line_no, "Chương trình quá dài (tối đa %d lệnh)", ASM_MAX_INST);
        }
        // Counts lines that fail in pass 2 too, so label targets match the TS parser.
        inst_lines++;
    }

    // ---- pass 2: operands (labels are all known now) ----
    uint64_t idx = 0;
    char err[ASM_MSG_LEN];
    it = (LineIter){ src, false };
    for(int line_no = 1; line_next(&it, &start, &end); line_no++){
        scan_line(&ln, start, end);
        if(ln.status != LINE_OK){
            continue;
        }
        while(take_label(&ln, &name)){
            // already handled in pass 1
        }
        if(ln.rest.n == 0 || ln.rest.p[0] == '.'){
            continue;
        }
        if(idx < ASM_MAX_INST){
            if(parse_inst(out, ln.rest, &out->code[idx], err)){
                out->src_line[idx] = line_no;
            }
            else{
                push_error(out, line_no, err);
            }
        }
        idx++;
    }

    if(out->error_count == 0 && idx == 0){
        add_error(out, 1, "Chương trình rỗng");
    }
    out->count = out->error_count == 0 ? idx : 0;
    return out->error_count;
}
