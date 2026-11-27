#include <string.h>
#include "helpers.h"
#include "disasm.h"

static void expect(Inst in, const char *want) {
    char buf[64];
    int k = fmt_inst(&in, buf, sizeof buf);
    int good = k == (int)strlen(want) && strcmp(buf, want) == 0;
    if (!good) printf("      got=\"%s\" k=%d\n", k >= 0 ? buf : "(err)", k);
    ok(want, good);
}

int main(void) {
    ok("reg_name r9b",  strcmp(reg_name(R9, 8), "r9b") == 0);
    ok("reg_name sp",   strcmp(reg_name(RSP, 16), "sp") == 0);
    ok("reg_name NULL", reg_name(RAX, 7) == NULL);

    expect(ins(OP_ADD,   R(RAX, 32), R(RCX, 32)),            "add eax, ecx");
    expect(ins(OP_MOV,   R(R15, 64), I(-1)),                 "mov r15, -1");
    expect(ins(OP_MOV,   M(32, RBX, RCX, 4, -8), I(5)),      "mov dword ptr [rbx + rcx*4 - 8], 5");
    expect(ins(OP_LEA,   R(RAX, 64), M(64, RBX, RBX, 1, 0)), "lea rax, qword ptr [rbx + rbx]");
    expect(ins(OP_CMP,   R(RSI, 8), I(0)),                   "cmp sil, 0");
    expect(ins(OP_MOVZX, R(RAX, 32), MB(8, RSI, 0)),         "movzx eax, byte ptr [rsi]");
    expect(ins(OP_MOV,   MA(64, 4096), I(1)),                "mov qword ptr [4096], 1");
    expect(ins(OP_MOV,   MB(32, RBP, 16), R(RDX, 32)),       "mov dword ptr [rbp + 16], edx");
    expect(jmp(3),                                           "jmp L3");
    expect(jcc(CC_LE, 3),                                    "jle L3");
    expect(jcc(CC_NE, 0),                                    "jne L0");
    expect(hlt(),                                            "hlt");

    char tiny[5];
    Inst a = ins(OP_ADD, R(RAX, 32), R(RCX, 32));
    int k = fmt_inst(&a, tiny, sizeof tiny);
    ok("tiny buf: k=12, \"add \"", k == 12 && strcmp(tiny, "add ") == 0);

    Inst bad = jcc((Cond)99, 0);
    ok("cond la -> -1", fmt_inst(&bad, tiny, sizeof tiny) == -1);

    printf(fails ? "\n%d FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}