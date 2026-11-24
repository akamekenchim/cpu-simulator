#include <stdio.h>
#include "cpu.h"
#include "mem.h"
#include "inst.h"
#include "exec.h"

static int fails = 0;
static void ok(const char *name, int cond) {
    printf("%s  %s\n", cond ? "PASS" : "FAIL", name);
    if (!cond) fails++;
}

// Helper dựng toán hạng (S4 sẽ chuyển sang header dùng chung)
static Operand R(Reg r, int bits) { return (Operand){ .kind = OPND_REG, .bits = bits, .reg = r }; }
static Operand I(int64_t v)       { return (Operand){ .kind = OPND_IMM, .imm = v }; }
static Operand M(int bits, bool hb, Reg base, bool hi, Reg idx, int sc, int64_t disp) {
    return (Operand){ .kind = OPND_MEM, .bits = bits,
        .mem = { .has_base = hb, .base = base, .has_index = hi, .index = idx, .scale = sc, .disp = disp } };
}
static Operand MA(int bits, int64_t addr) { return M(bits, false, RAX, false, RAX, 1, addr); }  // [addr]
static Fault run(Cpu *c, Opcode op, Operand d, Operand s) {
    Inst in = { .op = op, .dst = d, .src = s };
    return exec_inst(c, &in);
}

int main(void) {
    static Cpu c;
    cpu_init(&c);

    // --- MOV ---
    reg_write(&c, RAX, 64, 0x1122334455667788ULL);
    ok("mov eax,-1 xoa nua tren",  run(&c, OP_MOV, R(RAX,32), I(-1)) == FAULT_NONE && reg_read(&c,RAX,64) == 0xFFFFFFFFULL);
    ok("mov rax,-1",               run(&c, OP_MOV, R(RAX,64), I(-1)) == FAULT_NONE && reg_read(&c,RAX,64) == UINT64_MAX);
    reg_write(&c, RAX, 64, 0x1122334455667788ULL);
    ok("mov al,0x5A giu phan cao", run(&c, OP_MOV, R(RAX,8), I(0x5A)) == FAULT_NONE && reg_read(&c,RAX,64) == 0x112233445566775AULL);
    ok("mov dword [0x200], imm",   run(&c, OP_MOV, MA(32,0x200), I(0x11223344)) == FAULT_NONE && c.mem[0x200] == 0x44 && c.mem[0x203] == 0x11);
    reg_write(&c, RBX, 64, 0x1FC);
    ok("mov ecx,[rbx+4]",          run(&c, OP_MOV, R(RCX,32), M(32,true,RBX,false,RAX,1,4)) == FAULT_NONE && reg_read(&c,RCX,64) == 0x11223344);
    c.zf = true;
    run(&c, OP_MOV, R(RDX,32), I(5));
    ok("mov khong doi co",         c.zf);
    ok("mov vao imm -> BAD_OPERAND", run(&c, OP_MOV, I(1), R(RAX,32)) == FAULT_BAD_OPERAND);
    ok("mov mem,mem -> BAD_OPERAND", run(&c, OP_MOV, MA(32,0x200), MA(32,0x204)) == FAULT_BAD_OPERAND);
    ok("mem,mem: bo nho giu nguyen", c.mem[0x200] == 0x44);
    reg_write(&c, RAX, 64, 0x1234);
    ok("mov eax,[cuoi] -> OOB",    run(&c, OP_MOV, R(RAX,32), MA(32, MEM_SIZE - 2)) == FAULT_MEM_OOB);
    ok("fault: rax giu nguyen",    reg_read(&c,RAX,64) == 0x1234);

    // --- MOVZX ---
    c.mem[0x300] = 0xC3;
    reg_write(&c, RAX, 64, UINT64_MAX);
    ok("movzx eax, byte 0xC3",     run(&c, OP_MOVZX, R(RAX,32), MA(8,0x300)) == FAULT_NONE && reg_read(&c,RAX,64) == 0xC3);
    reg_write(&c, RDX, 64, UINT64_MAX);
    ok("movzx rdx, word [0x200]",  run(&c, OP_MOVZX, R(RDX,64), MA(16,0x200)) == FAULT_NONE && reg_read(&c,RDX,64) == 0x3344);
    reg_write(&c, RCX, 64, 0xFFFF);
    ok("movzx eax, cl",            run(&c, OP_MOVZX, R(RAX,32), R(RCX,8)) == FAULT_NONE && reg_read(&c,RAX,64) == 0xFF);

    // --- LEA ---
    reg_write(&c, RBX, 64, 0x1000);
    reg_write(&c, RCX, 64, 3);
    c.zf = true; c.cf = true;
    ok("lea rax,[rbx+rcx*4+8]",    run(&c, OP_LEA, R(RAX,64), M(64,true,RBX,true,RCX,4,8)) == FAULT_NONE && reg_read(&c,RAX,64) == 0x1014);
    ok("lea khong doi co",         c.zf && c.cf);
    reg_write(&c, RBX, 64, 0);
    ok("lea [rbx-1] ngoai vung, khong fault", run(&c, OP_LEA, R(RAX,64), M(64,true,RBX,false,RAX,1,-1)) == FAULT_NONE && reg_read(&c,RAX,64) == UINT64_MAX);
    reg_write(&c, RBX, 64, 0xFFFFFFFF);
    ok("lea eax,[rbx+1] cat 32-bit", run(&c, OP_LEA, R(RAX,32), M(64,true,RBX,false,RAX,1,1)) == FAULT_NONE && reg_read(&c,RAX,64) == 0);
    ok("lea rax, rbx -> BAD_OPERAND", run(&c, OP_LEA, R(RAX,64), R(RBX,64)) == FAULT_BAD_OPERAND);

    // --- ADD / SUB / CMP ---
    reg_write(&c, RAX, 64, 0x7FFFFFFF);
    ok("add eax,1 -> OF",          run(&c, OP_ADD, R(RAX,32), I(1)) == FAULT_NONE && reg_read(&c,RAX,64) == 0x80000000 && c.of && !c.cf);
    reg_write(&c, RCX, 64, 3);
    ok("cmp ecx,5 khong ghi",      run(&c, OP_CMP, R(RCX,32), I(5)) == FAULT_NONE && reg_read(&c,RCX,64) == 3 && c.cf && c.sf);
    ok("add dword [0x200],1",      run(&c, OP_ADD, MA(32,0x200), I(1)) == FAULT_NONE && c.mem[0x200] == 0x45);
    ok("sub eax,eax -> 0, ZF",     run(&c, OP_SUB, R(RAX,32), R(RAX,32)) == FAULT_NONE && reg_read(&c,RAX,64) == 0 && c.zf);

    // --- IMUL ---
    reg_write(&c, RAX, 64, 6); reg_write(&c, RCX, 64, 7);
    c.zf = true;
    ok("imul eax,ecx 6*7",         run(&c, OP_IMUL, R(RAX,32), R(RCX,32)) == FAULT_NONE && reg_read(&c,RAX,64) == 42 && !c.cf && !c.of);
    ok("imul giu ZF (undefined)",  c.zf);
    reg_write(&c, RAX, 64, 0x10000); reg_write(&c, RCX, 64, 0x10000);
    ok("imul32 0x10000^2 tran",    run(&c, OP_IMUL, R(RAX,32), R(RCX,32)) == FAULT_NONE && reg_read(&c,RAX,64) == 0 && c.cf && c.of);
    reg_write(&c, RAX, 32, (uint32_t)-3); reg_write(&c, RCX, 64, 4);
    ok("imul32 -3*4 khong tran",   run(&c, OP_IMUL, R(RAX,32), R(RCX,32)) == FAULT_NONE && reg_read(&c,RAX,64) == 0xFFFFFFF4 && !c.cf && !c.of);
    reg_write(&c, RAX, 32, (uint32_t)-1); reg_write(&c, RCX, 32, (uint32_t)-1);
    ok("imul32 -1*-1 = 1",         run(&c, OP_IMUL, R(RAX,32), R(RCX,32)) == FAULT_NONE && reg_read(&c,RAX,64) == 1 && !c.of);
    reg_write(&c, RAX, 64, (uint64_t)INT64_MAX); reg_write(&c, RCX, 64, 2);
    ok("imul64 INT64_MAX*2 tran",  run(&c, OP_IMUL, R(RAX,64), R(RCX,64)) == FAULT_NONE && reg_read(&c,RAX,64) == 0xFFFFFFFFFFFFFFFEULL && c.cf && c.of);
    reg_write(&c, RAX, 64, (uint64_t)INT64_MIN); reg_write(&c, RCX, 64, UINT64_MAX);
    ok("imul64 INT64_MIN*-1 tran", run(&c, OP_IMUL, R(RAX,64), R(RCX,64)) == FAULT_NONE && reg_read(&c,RAX,64) == 0x8000000000000000ULL && c.of);
    reg_write(&c, RAX, 64, 5);
    ok("imul eax, 10 (imm)",       run(&c, OP_IMUL, R(RAX,32), I(10)) == FAULT_NONE && reg_read(&c,RAX,64) == 50);
    ok("imul [mem],eax -> BAD_OPERAND", run(&c, OP_IMUL, MA(32,0x200), R(RAX,32)) == FAULT_BAD_OPERAND);

    // --- opcode lạ ---
    Inst bad = { .op = (Opcode)99 };
    ok("opcode la -> BAD_OPCODE",  exec_inst(&c, &bad) == FAULT_BAD_OPCODE);

    printf(fails ? "\n%d test FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}