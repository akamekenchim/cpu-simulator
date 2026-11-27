#ifndef TEST_HELPERS_H
#define TEST_HELPERS_H

#include <stdio.h>
#include "inst.h"
#include "run.h"

static int fails = 0;
static inline void ok(const char *name, int cond) {
    printf("%s  %s\n", cond ? "PASS" : "FAIL", name);
    if (!cond) fails++;
}

static inline Operand R(Reg r, int bits) { return (Operand){ .kind = OPND_REG, .bits = bits, .reg = r }; }
static inline Operand I(int64_t v)       { return (Operand){ .kind = OPND_IMM, .imm = v }; }
static inline Operand MA(int bits, int64_t addr) {
    return (Operand){ .kind = OPND_MEM, .bits = bits, .mem = { .disp = addr } };
}

static inline Inst ins(Opcode op, Operand d, Operand s) { return (Inst){ .op = op, .dst = d, .src = s }; }
static inline Inst jmp(int64_t target)            { return (Inst){ .op = OP_JMP, .dst = I(target) }; }
static inline Inst jcc(Cond cc, int64_t target)   { return (Inst){ .op = OP_JCC, .cond = cc, .dst = I(target) }; }
static inline Inst hlt(void)                      { return (Inst){ .op = OP_HLT }; }
static inline Operand M(int bits, Reg base, Reg index, int scale, int64_t disp) {
    return (Operand){ .kind = OPND_MEM, .bits = bits,
        .mem = { .has_base = 1, .base = base, .has_index = 1, .index = index,
                 .scale = scale, .disp = disp } };
}
static inline Operand MB(int bits, Reg base, int64_t disp) {   // chỉ base
    return (Operand){ .kind = OPND_MEM, .bits = bits,
        .mem = { .has_base = 1, .base = base, .disp = disp } };
}
#define PROG(arr) ((Program){ (arr), sizeof(arr) / sizeof((arr)[0]) })

#endif