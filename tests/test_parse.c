#include <string.h>
#include "helpers.h"
#include "parse.h"
#include "exec.h"

// Same text as web/ui/src/engine/demos.ts (the six programs the web UI ships with).
static const char *DEMO[6] = {
    "# Tính 1 + 2 + ... + 10, kết quả ở eax\n"
    "mov eax, 0          # tổng = 0\n"
    "mov ecx, 1          # i = 1\n"
    "loop:\n"
    "    add eax, ecx    # tổng += i\n"
    "    add ecx, 1      # i++\n"
    "    cmp ecx, 10     # so sánh i với 10\n"
    "    jle loop        # i <= 10 thì lặp tiếp\n"
    "hlt\n",

    "# Little-endian: byte thấp nằm ở địa chỉ thấp\n"
    "mov dword [0x1000], 0x11223344\n"
    "movzx eax, byte [0x1000]   # eax = 0x44\n"
    "movzx ecx, byte [0x1003]   # ecx = 0x11\n"
    "hlt\n",

    "# Quan sát cờ sau mỗi phép cộng 32-bit\n"
    "mov eax, -1           # eax = 0xFFFFFFFF\n"
    "add eax, 1            # = 0 -> ZF=1, CF=1, OF=0\n"
    "mov ecx, 0x7FFFFFFF   # số dương lớn nhất 32-bit\n"
    "add ecx, 1            # = 0x80000000 -> OF=1, SF=1, CF=0\n"
    "hlt\n",

    "# Bộ nhớ chỉ có 64 KiB (0x0000..0xFFFF)\n"
    "mov eax, 7\n"
    "mov eax, dword [0xFFFE]   # cần 4 byte 0xFFFE..0x10001 -> MEM_OOB\n"
    "hlt\n",

    "# Không bao giờ tới hlt\n"
    "start:\n"
    "    jmp start\n",

    "# Mô phỏng prologue/epilogue của một hàm (chưa có push/pop/call)\n"
    "mov rsp, 0x8000            # đỉnh stack ban đầu\n"
    "mov rbp, rsp               # rbp = khung của hàm\n"
    "sub rsp, 32                # cấp 32 byte cho biến cục bộ\n"
    "mov qword [rbp - 8], 100   # a = 100\n"
    "mov qword [rbp - 16], 23   # b = 23\n"
    "mov rax, 0x1122334455667788\n"
    "mov qword [rsp], rax       # ô thấp nhất của khung\n"
    "mov rax, qword [rbp - 8]   # rax = a\n"
    "add rax, qword [rbp - 16]  # rax = a + b = 123\n"
    "mov qword [rbp - 24], rax  # c = a + b\n"
    "lea rdx, [rbp - 24]        # rdx = địa chỉ của c\n"
    "mov rsp, rbp               # epilogue: thu hồi vùng biến cục bộ\n"
    "hlt\n",
};

#define SEMICOLON_MSG "Dùng # để viết chú thích (GNU as). Trong GAS, ';' dùng để ngăn cách lệnh, công cụ này chưa hỗ trợ"

static AsmProgram P;   // ~45 KB: static, never on the stack
static Cpu c;

static bool same_operand(const Operand *a, const Operand *b) {
    if(a->kind != b->kind || a->bits != b->bits || a->imm != b->imm){
        return false;
    }
    if(a->kind == OPND_REG && a->reg != b->reg){
        return false;
    }
    const MemRef *x = &a->mem, *y = &b->mem;
    return x->has_base == y->has_base && x->has_index == y->has_index
        && (!x->has_base || x->base == y->base) && (!x->has_index || x->index == y->index)
        && x->scale == y->scale && x->disp == y->disp;
}

static bool same_inst(const Inst *a, const Inst *b) {
    return a->op == b->op && a->cond == b->cond && same_operand(&a->dst, &b->dst) && same_operand(&a->src, &b->src);
}

static bool parses(const char *src) {
    return asm_parse(src, &P) == 0;
}

// Message of the first error, "" when the source is valid.
static const char *err0(const char *src) {
    if(asm_parse(src, &P) == 0){
        return "";
    }
    return P.errors[0].msg;
}

static bool err_has(const char *src, const char *sub) {
    return strstr(err0(src), sub) != NULL;
}

static bool err_is(const char *src, const char *msg) {
    return strcmp(err0(src), msg) == 0;
}

static int err_line0(const char *src) {
    if(asm_parse(src, &P) == 0){
        return 0;
    }
    return P.errors[0].line;
}

// Parses + runs from a fresh CPU. Returns the run fault, or -1 if parsing failed.
static int run_src(const char *src, uint64_t max_steps) {
    if(asm_parse(src, &P) != 0){
        printf("     parse: line %d: %s\n", P.errors[0].line, P.errors[0].msg);
        return -1;
    }
    Program prog = { P.code, P.count };
    cpu_init(&c);
    return cpu_run(&c, &prog, max_steps);
}

static bool utf8_valid(const char *s) {
    const unsigned char *p = (const unsigned char *)s;
    while(*p){
        int n = *p < 0x80 ? 1 : (*p & 0xE0) == 0xC0 ? 2 : (*p & 0xF0) == 0xE0 ? 3 : (*p & 0xF8) == 0xF0 ? 4 : 0;
        if(n == 0){
            return false;
        }
        for(int i = 1; i < n; i++){
            if((p[i] & 0xC0) != 0x80){
                return false;
            }
        }
        p += n;
    }
    return true;
}

static uint64_t mem64(uint64_t addr) {
    uint64_t v = 0;
    mem_read(&c, addr, 8, &v);
    return v;
}

int main(void) {
    static char big[8192];

    // --- 1. six demos: instruction counts ---
    static const uint64_t demo_len[6] = { 7, 4, 5, 3, 1, 13 };
    for(int d = 0; d < 6; d++){
        char name[64];
        snprintf(name, sizeof name, "demo %d parse + so lenh = %d", d, (int)demo_len[d]);
        ok(name, parses(DEMO[d]) && P.count == demo_len[d]);
    }

    // --- 2. demo 0: src_line, label, same Inst as tests/helpers.h, result ---
    parses(DEMO[0]);
    static const int want_line0[7] = { 2, 3, 5, 6, 7, 8, 9 };
    ok("demo 0 src_line = 2,3,5,6,7,8,9", memcmp(P.src_line, want_line0, sizeof want_line0) == 0);
    ok("demo 0 label loop -> 2", P.label_count == 1 && strcmp(P.labels[0].name, "loop") == 0 && P.labels[0].target == 2);
    Inst want0[] = {
        ins(OP_MOV, R(RAX,32), I(0)), ins(OP_MOV, R(RCX,32), I(1)), ins(OP_ADD, R(RAX,32), R(RCX,32)),
        ins(OP_ADD, R(RCX,32), I(1)), ins(OP_CMP, R(RCX,32), I(10)), jcc(CC_LE, 2), hlt(),
    };
    bool same = true;
    for(int i = 0; i < 7; i++){
        same = same && same_inst(&P.code[i], &want0[i]);
    }
    ok("demo 0 Inst giong helpers.h", same);
    ok("demo 0 chay: eax=55 ecx=11 halted", run_src(DEMO[0], 1000) == FAULT_NONE
       && reg_read(&c, RAX, 64) == 55 && reg_read(&c, RCX, 64) == 11 && c.halted);

    // --- 3. demos 1..5 run to the expected state ---
    ok("demo 1 little-endian", run_src(DEMO[1], 100) == FAULT_NONE && reg_read(&c, RAX, 64) == 0x44
       && reg_read(&c, RCX, 64) == 0x11 && c.mem[0x1000] == 0x44 && c.mem[0x1003] == 0x11);
    {
        parses(DEMO[1]);
        Inst w = ins(OP_MOV, MA(32, 0x1000), I(0x11223344));
        Inst z = ins(OP_MOVZX, R(RAX,32), MA(8, 0x1000));
        ok("demo 1 Inst mem tuyet doi giong MA()", same_inst(&P.code[0], &w) && same_inst(&P.code[1], &z));
    }
    {
        parses(DEMO[2]);
        Program prog = { P.code, P.count };
        cpu_init(&c);
        cpu_step(&c, &prog);
        cpu_step(&c, &prog);
        ok("demo 2 0xFFFFFFFF+1: ZF CF", c.zf && c.cf && !c.sf && !c.of && reg_read(&c, RAX, 64) == 0);
        cpu_run(&c, &prog, 100);
        ok("demo 2 0x7FFFFFFF+1: SF OF", !c.zf && !c.cf && c.sf && c.of && reg_read(&c, RCX, 64) == 0x80000000u);
    }
    ok("demo 3 MEM_OOB, rip=1, eax=7", run_src(DEMO[3], 100) == FAULT_MEM_OOB && c.rip == 1
       && reg_read(&c, RAX, 64) == 7 && !c.halted);
    ok("demo 4 STEP_LIMIT, label start -> 0", run_src(DEMO[4], 200) == FAULT_STEP_LIMIT
       && P.label_count == 1 && P.labels[0].target == 0 && c.rip == 0);
    ok("demo 5 rax=123 rsp=rbp=0x8000 rdx=0x7FE8", run_src(DEMO[5], 100) == FAULT_NONE && c.halted
       && reg_read(&c, RAX, 64) == 123 && c.reg[RSP] == 0x8000 && c.reg[RBP] == 0x8000 && c.reg[RDX] == 0x7FE8);
    ok("demo 5 bien cuc bo", mem64(0x8000 - 8) == 100 && mem64(0x8000 - 16) == 23 && mem64(0x8000 - 24) == 123
       && mem64(0x8000 - 32) == 0x1122334455667788ULL);
    {
        parses(DEMO[5]);
        Inst w3 = ins(OP_MOV, MB(64, RBP, -8), I(100));
        Inst w6 = ins(OP_MOV, MB(64, RSP, 0), R(RAX,64));
        Inst w10 = ins(OP_LEA, R(RDX,64), MB(64, RBP, -24));
        ok("demo 5 Inst [rbp - 8], [rsp], lea", same_inst(&P.code[3], &w3) && same_inst(&P.code[6], &w6)
           && same_inst(&P.code[10], &w10));
    }

    // --- 4. comments, ';', directives, line endings, Unicode spaces ---
    ok("comment # ca dong / cuoi dong / dinh lien", parses("# đầu\n   # thụt lề\nmov eax, 1   # cuối dòng\nhlt#dính liền")
       && P.count == 2 && P.src_line[0] == 3 && P.src_line[1] == 4);
    ok("';' trong code -> dung 1 loi dong 2, dung nguyen van",
       asm_parse("mov eax, 1\nmov ebx, 2 ; chú thích kiểu NASM\nhlt", &P) == 1 && P.errors[0].line == 2
       && strcmp(P.errors[0].msg, SEMICOLON_MSG) == 0);
    ok("';' trong comment # hop le", parses("mov eax, 1 # a; b\nhlt") && P.count == 2);
    ok("directive bo qua, label main -> 0", parses(".intel_syntax noprefix\n.text\n.globl main\nmain:\n  mov eax, 1\n  hlt")
       && P.count == 2 && P.src_line[0] == 5 && P.src_line[1] == 6 && P.label_count == 1 && P.labels[0].target == 0);
    ok(".global cung bo qua", parses(".global main\nhlt"));
    ok("directive la -> dong 2, neu ten", err_line0("mov eax, 1\n.data\nhlt") == 2 && err_has("mov eax, 1\n.data\nhlt", "'.data'"));
    ok(".intel_syntax prefix -> loi noprefix", err_line0(".intel_syntax prefix\nhlt") == 1
       && err_is(".intel_syntax prefix\nhlt", "Chỉ hỗ trợ '.intel_syntax noprefix'"));
    ok("CRLF", parses("mov eax, 1\r\nhlt\r\n") && P.count == 2 && P.src_line[1] == 2);
    ok("NBSP va BOM coi nhu khoang trang", parses("\xEF\xBB\xBFmov\xC2\xA0" "eax,\xC2\xA0" "5\nhlt")
       && P.code[0].src.imm == 5);
    ok("chu hoa", parses("MOV EAX, 0X1F\nHLT") && P.code[0].src.imm == 31);

    // --- 5. labels ---
    ok("label toi (forward)", run_src("jmp end\nmov eax, 1\nend:\nhlt", 100) == FAULT_NONE && c.halted && c.reg[RAX] == 0);
    ok("label lui + cung dong voi lenh", run_src("mov ecx, 3\nlp: sub ecx, 1\njne lp\nhlt", 100) == FAULT_NONE
       && c.reg[RCX] == 0 && P.labels[0].target == 1);
    ok("label hoa thuong", run_src("jmp Done\nmov eax, 1\nDONE:\nhlt", 100) == FAULT_NONE && c.reg[RAX] == 0);
    ok("nhieu label mot dong, 'x :' co khoang trang", parses("a: b : c:mov eax, 1\nhlt") && P.label_count == 3
       && P.labels[2].target == 0 && P.count == 2);
    ok("label .L1 va $x", parses(".L1:\n$x:\njmp .l1\njmp $x\nhlt") && P.label_count == 2);
    ok("label trung -> dong 3", err_line0("a:\nmov eax, 1\na:\nhlt") == 3 && err_is("a:\nmov eax, 1\na:\nhlt", "Label 'a' bị định nghĩa lại"));
    ok("label khong ton tai", err_line0("mov eax, 1\njmp nowhere\nhlt") == 2
       && err_is("mov eax, 1\njmp nowhere\nhlt", "Không tìm thấy label 'nowhere'"));
    ok("ten thanh ghi lam label", err_line0("rax:\nhlt") == 1 && err_is("rax:\nhlt", "'rax' là tên thanh ghi, không dùng làm label"));
    ok("label dem ca lenh loi (target theo luot 1)", asm_parse("mov eax\nx:\nhlt", &P) == 1 && P.labels[0].target == 1);
    ok("label dung cho mov -> loi", err_is("mov eax, loop\nhlt", "Label 'loop' chỉ dùng được cho jmp/jcc"));
    ok("jmp rax -> loi", err_is("jmp rax\nhlt", "jmp chỉ nhận label hoặc chỉ số lệnh"));
    ok("jmp 99 -> BAD_RIP, rip=99", run_src("jmp 99\nhlt", 100) == FAULT_BAD_RIP && c.rip == 99);
    {
        bool alias = parses("jnge a\njnbe a\njz a\njnc a\na:\nhlt") && P.code[0].cond == CC_L && P.code[1].cond == CC_A
            && P.code[2].cond == CC_E && P.code[3].cond == CC_AE && P.code[0].op == OP_JCC && P.code[0].dst.imm == 4;
        ok("bang alias jcc", alias);
    }

    // --- 6. instruction-level errors ---
    ok("mov thieu toan hang", err_line0("mov eax\nhlt") == 1 && err_is("mov eax\nhlt", "mov cần 2 toán hạng (đang có 1)"));
    ok("hlt eax", err_line0("mov eax, 1\nhlt eax") == 2 && err_has("mov eax, 1\nhlt eax", "cần 0 toán hạng"));
    ok("jmp khong toan hang", err_has("jmp\nhlt", "cần 1 toán hạng (đang có 0)"));
    ok("mov 3 toan hang", err_is("mov eax, 1, 2\nhlt", "mov cần 2 toán hạng (đang có 3)"));
    ok("toan hang rong", err_is("mov eax,\nhlt", "Thiếu toán hạng"));
    ok("mem-mem", err_is("mov qword [0x10], qword [0x20]\nhlt", "mov không cho phép cả hai toán hạng đều là bộ nhớ"));
    ok("thieu kich thuoc", err_has("mov [0x10], 5\nhlt", "Không rõ kích thước"));
    ok("suy kich thuoc tu thanh ghi", parses("mov [0x10], eax\nhlt") && P.code[0].dst.bits == 32);
    ok("suy kich thuoc nguon tu dich", parses("add eax, [rbx]\nhlt") && P.code[0].src.bits == 32);
    ok("kich thuoc khong khop", err_is("mov eax, bx\nhlt", "Kích thước không khớp: 32-bit và 16-bit"));
    ok("dich la so", err_is("mov 5, eax\nhlt", "Toán hạng đích của mov phải là thanh ghi hoặc bộ nhớ"));
    ok("imul dich bo nho", err_is("imul dword [rbx], eax\nhlt", "imul (2 toán hạng): đích phải là thanh ghi"));
    ok("lenh chua ho tro", err_is("push rax\nhlt", "Lệnh 'push' chưa được hỗ trợ (có: mov, movzx, lea, add, sub, cmp, imul, jmp, jcc, hlt)"));
    ok("khong hieu toan hang", err_is("mov eax, 1x\nhlt", "Không hiểu toán hạng '1x'"));
    ok("movzx dich bo nho", err_is("movzx [rbx], al\nhlt", "movzx: đích phải là thanh ghi"));
    ok("movzx nguon so", err_is("movzx eax, 5\nhlt", "movzx: nguồn phải là thanh ghi hoặc bộ nhớ"));
    ok("movzx thieu byte/word", err_is("movzx eax, [rbx]\nhlt", "movzx: cần ghi rõ byte/word trước [...]"));
    ok("movzx nguon >= dich", err_is("movzx eax, eax\nhlt", "movzx: nguồn (32-bit) phải nhỏ hơn đích (32-bit)"));
    ok("lea dich 8-bit", err_is("lea al, [rbx]\nhlt", "lea: đích phải là thanh ghi 16/32/64-bit"));
    ok("lea nguon khong phai dia chi", err_is("lea rax, rbx\nhlt", "lea: nguồn phải là địa chỉ [...]"));
    ok("lea bo qua tien to, bits = dich", parses("lea eax, qword [rbx]\nhlt") && P.code[0].src.bits == 32);
    ok("chuong trinh rong", asm_parse("# chỉ có comment\n\n", &P) == 1 && P.errors[0].line == 1
       && strcmp(P.errors[0].msg, "Chương trình rỗng") == 0 && P.count == 0);
    ok("NULL -> chuong trinh rong", asm_parse(NULL, &P) == 1);
    ok("loi -> count = 0", asm_parse("mov eax, 1\nmov eax\nhlt", &P) == 1 && P.count == 0);
    {
        int n = asm_parse("mov eax\nmov ebx, 1 ; x\njmp nope\nhlt", &P);
        ok("nhieu loi sap theo dong 1,2,3", n == 3 && P.errors[0].line == 1 && P.errors[1].line == 2 && P.errors[2].line == 3);
    }

    // --- 7. numbers ---
    ok("hex 0x1f", parses("mov eax, 0x1f\nhlt") && P.code[0].src.imm == 31);
    ok("bin 0b101", parses("mov eax, 0b101\nhlt") && P.code[0].src.imm == 5);
    ok("am -5, '- 5', '+7'", parses("mov eax, -5\nmov ebx, - 5\nmov ecx, +7\nhlt") && P.code[0].src.imm == -5
       && P.code[1].src.imm == -5 && P.code[2].src.imm == 7);
    ok("gach duoi 1_000, 0xffff_ffff", parses("mov eax, 1_000\nmov ebx, 0xffff_ffff\nhlt") && P.code[0].src.imm == 1000
       && P.code[1].src.imm == 0xFFFFFFFFLL);
    ok("0x_ khong phai so", err_is("mov eax, 0x_\nhlt", "Không hiểu toán hạng '0x_'"));
    ok("_1 la label, khong phai so", err_has("mov eax, _1\nhlt", "chỉ dùng được cho jmp/jcc"));
    ok("al 256 khong vua", err_is("mov al, 256\nhlt", "Hằng số 256 không vừa 8-bit"));
    ok("al -128 vua, -129 khong", parses("mov al, -128\nhlt") && err_is("mov al, -129\nhlt", "Hằng số -129 không vừa 8-bit"));
    ok("eax 0xFFFFFFFF vua, 2^32 khong", parses("mov eax, 0xFFFFFFFF\nhlt")
       && err_is("mov eax, 0x100000000\nhlt", "Hằng số 4294967296 không vừa 32-bit"));
    ok("rax 0xFFFFFFFFFFFFFFFF = -1", parses("mov rax, 0xFFFFFFFFFFFFFFFF\nhlt") && P.code[0].src.imm == -1);
    ok("rax -2^63 vua", parses("mov rax, -9223372036854775808\nhlt") && P.code[0].src.imm == INT64_MIN);
    ok("rax -2^63-1 khong vua", err_is("mov rax, -9223372036854775809\nhlt", "Hằng số -9223372036854775809 không vừa 64-bit"));
    ok("tran uint64 -> in text goc", err_is("mov rax, 0x1_0000_0000_0000_0000\nhlt", "Hằng số 0x1_0000_0000_0000_0000 không vừa 64-bit"));
    ok("tran uint64 thap phan", err_has("mov rax, 18446744073709551616\nhlt", "không vừa 64-bit"));
    ok("-0 = 0", parses("mov eax, -0\nhlt") && P.code[0].src.imm == 0);

    // --- 8. address forms ---
    ok("[rbx + rcx*4 - 8]", parses("mov dword [rbx + rcx*4 - 8], 5\nhlt")
       && same_operand(&P.code[0].dst, &(Operand){ 0 }) == false
       && same_operand(&P.code[0].dst, &(Operand){ .kind = OPND_MEM, .bits = 32,
              .mem = { .has_base = 1, .base = RBX, .has_index = 1, .index = RCX, .scale = 4, .disp = -8 } }));
    ok("dword ptr [rbx] == dword [rbx]", parses("mov dword ptr [rbx], 1\nhlt") && P.code[0].dst.bits == 32
       && P.code[0].dst.mem.has_base && P.code[0].dst.mem.base == RBX);
    ok("[rcx*2] chi index", parses("mov eax, [rcx*2]\nhlt") && !P.code[0].src.mem.has_base
       && P.code[0].src.mem.has_index && P.code[0].src.mem.scale == 2);
    ok("[2*rcx + rbx] scale truoc", parses("mov eax, [2*rcx + rbx]\nhlt") && P.code[0].src.mem.base == RBX
       && P.code[0].src.mem.index == RCX && P.code[0].src.mem.scale == 2);
    ok("[rbx + rcx] index scale 1", parses("mov eax, [rbx + rcx]\nhlt") && P.code[0].src.mem.index == RCX
       && P.code[0].src.mem.scale == 1);
    ok("[-8 + rbp + 0x10]", parses("mov eax, [-8 + rbp + 0x10]\nhlt") && P.code[0].src.mem.disp == 8);
    ok("[rsp] lam base", parses("mov eax, [rsp]\nhlt") && P.code[0].src.mem.base == RSP);
    ok("lea [rbx + rbx*2 + 4] = 0x34", run_src("mov rbx, 0x10\nlea rax, [rbx + rbx*2 + 4]\nhlt", 10) == FAULT_NONE
       && c.reg[RAX] == 0x34);
    ok("disp cong don chinh xac", parses("mov eax, [0xFFFFFFFFFFFFFFFF - 0xFFFFFFFFFFFFFFF0]\nhlt") && P.code[0].src.mem.disp == 15);
    ok("disp bien: 2^63-1 va -2^63", parses("lea rax, [0x7FFFFFFFFFFFFFFF]\nlea rax, [-0x8000000000000000]\nhlt")
       && P.code[0].src.mem.disp == INT64_MAX && P.code[1].src.mem.disp == INT64_MIN);
    ok("disp 2^63 -> loi", err_is("lea rax, [0x8000000000000000]\nhlt", "Độ dời (disp) vượt 64-bit"));
    ok("eax trong dia chi", err_is("mov eax, [eax]\nhlt", "Thanh ghi trong địa chỉ phải 64-bit (dùng rax, không dùng eax)"));
    ok("r8d trong dia chi", err_has("mov eax, [r8d]\nhlt", "dùng r8, không dùng r8d"));
    ok("rsp lam index", err_is("mov eax, [rbx + rsp*2]\nhlt", "rsp không được làm index"));
    ok("tru thanh ghi", err_is("mov eax, [rbx - rcx]\nhlt", "Không được trừ thanh ghi trong địa chỉ ('-rcx')"));
    ok("scale 3", err_is("mov eax, [rbx*3]\nhlt", "scale phải là 1, 2, 4 hoặc 8 (đang là 3)"));
    ok("3 thanh ghi", err_is("mov eax, [rax + rbx + rcx]\nhlt", "Địa chỉ chỉ có tối đa 1 base + 1 index"));
    ok("2 dau lien nhau", err_is("mov eax, [rbx -- 8]\nhlt", "Địa chỉ không hợp lệ [rbx -- 8]"));
    ok("dau o cuoi", err_has("mov eax, [rbx +]\nhlt", "Địa chỉ không hợp lệ"));
    ok("dia chi rong", err_is("mov eax, []\nhlt", "Địa chỉ bộ nhớ rỗng []"));
    ok("thieu ]", err_is("mov eax, dword [rbx\nhlt", "Thiếu ']' trong 'dword [rbx'"));
    ok("kich thuoc la", err_is("mov eax, foo [rbx]\nhlt", "'foo' không phải kích thước (byte/word/dword/qword)"));
    ok("tien to sai", err_is("mov eax, dword ptr ptr [rbx]\nhlt", "Tiền tố không hợp lệ 'dword ptr ptr'"));
    ok("reg* thieu scale", err_is("mov eax, [rax*]\nhlt", "'rax*' không hợp lệ (dạng đúng: reg*scale)"));
    ok("2 dau *", err_is("mov eax, [rax*2*2]\nhlt", "'rax*2*2' không hợp lệ"));
    ok("khong phai thanh ghi", err_is("mov eax, [foo]\nhlt", "'foo' không phải thanh ghi"));

    // --- 9. limits ---
    {
        size_t k = 0;
        for(int i = 0; i < ASM_MAX_INST; i++){
            k += (size_t)snprintf(big + k, sizeof big - k, "add eax, 1\n");
        }
        snprintf(big + k, sizeof big - k, "hlt\n");
        ok("257 lenh -> loi dong 257", asm_parse(big, &P) == 1 && P.errors[0].line == ASM_MAX_INST + 1
           && strstr(P.errors[0].msg, "quá dài") != NULL);
        big[k] = '\0';
        ok("256 lenh -> OK", asm_parse(big, &P) == 0 && P.count == ASM_MAX_INST);
    }
    {
        size_t k = (size_t)snprintf(big, sizeof big, "mov eax, 1  ");
        while(k < ASM_LINE_LEN + 10){
            big[k++] = ' ';
        }
        snprintf(big + k, sizeof big - k, "\nhlt");
        ok("dong qua dai -> loi dong 1", err_line0(big) == 1 && err_has(big, "Dòng quá dài"));
        k = (size_t)snprintf(big, sizeof big, "mov eax, 1 # ");
        while(k < 1000){
            big[k++] = 'x';
        }
        snprintf(big + k, sizeof big - k, "\nhlt");
        ok("comment dai khong tinh", parses(big));
    }
    {
        size_t k = 0;
        for(int i = 0; i <= ASM_MAX_LABELS; i++){
            k += (size_t)snprintf(big + k, sizeof big - k, "l%d:\n", i);
        }
        snprintf(big + k, sizeof big - k, "hlt\n");
        ok("65 label -> loi dong 65", err_line0(big) == ASM_MAX_LABELS + 1 && err_has(big, "Quá nhiều label"));
    }
    ok("label 32 ky tu -> qua dai", err_has("abcdefghijabcdefghijabcdefghijab:\nhlt", "quá dài")
       && parses("abcdefghijabcdefghijabcdefghija:\nhlt"));
    {
        // pass-2 errors on lines 1..20, pass-1 errors on lines 21..40: the 32 kept must be lines 1..32
        size_t k = 0;
        for(int i = 0; i < 20; i++){
            k += (size_t)snprintf(big + k, sizeof big - k, "mov eax\n");
        }
        for(int i = 0; i < 20; i++){
            k += (size_t)snprintf(big + k, sizeof big - k, "x;\n");
        }
        int n = asm_parse(big, &P);
        bool sorted = n == ASM_MAX_ERRORS;
        for(int i = 0; i < n; i++){
            sorted = sorted && P.errors[i].line == i + 1;
        }
        ok("40 loi -> giu 32 loi dau theo dong", sorted);
    }
    {
        size_t k = (size_t)snprintf(big, sizeof big, "mov eax, ");
        for(int i = 0; i < 120; i++){
            k += (size_t)snprintf(big + k, sizeof big - k, "đ");
        }
        snprintf(big + k, sizeof big - k, "\nhlt");
        ok("thong bao bi cat van la UTF-8 hop le", err_has(big, "Không hiểu toán hạng") && utf8_valid(P.errors[0].msg));
    }

    printf(fails ? "\n%d test FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}
