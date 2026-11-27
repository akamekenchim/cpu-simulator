#include "helpers.h"
#include "exec.h"
#include "mem.h"

static bool is_access(const MemAccess *a, uint64_t addr, int bytes, bool write) {
    return a->addr == addr && a->bytes == bytes && a->write == write;
}

int main(void) {
    static Cpu c;
    static MemLog log;
    uint64_t v = 0;

    cpu_init(&c);
    mem_set_log(&log);

    // --- 1. direct mem_read / mem_write ---
    ok("ghi duoc ghi nhan", mem_write(&c, 0x100, 4, 0xAABBCCDD) == FAULT_NONE && log.count == 1
       && is_access(&log.list[0], 0x100, 4, true));
    ok("doc duoc ghi nhan", mem_read(&c, 0x102, 2, &v) == FAULT_NONE && v == 0xAABB && log.count == 2
       && is_access(&log.list[1], 0x102, 2, false));

    // --- 2. failed accesses are not logged ---
    log.count = 0;
    ok("doc OOB khong ghi nhan", mem_read(&c, MEM_SIZE - 2, 4, &v) == FAULT_MEM_OOB && log.count == 0);
    ok("ghi OOB khong ghi nhan", mem_write(&c, MEM_SIZE, 1, 0) == FAULT_MEM_OOB && log.count == 0);
    ok("width sai khong ghi nhan", mem_write(&c, 0x10, 3, 0) == FAULT_BAD_WIDTH && log.count == 0);
    ok("byte cuoi cung hop le", mem_read(&c, MEM_SIZE - 1, 1, &v) == FAULT_NONE && log.count == 1
       && is_access(&log.list[0], MEM_SIZE - 1, 1, false));

    // --- 3. through exec_inst ---
    log.count = 0;
    Inst add = ins(OP_ADD, MA(32, 0x1000), I(1));
    ok("add dword [x],1 -> doc roi ghi", exec_inst(&c, &add) == FAULT_NONE && log.count == 2
       && is_access(&log.list[0], 0x1000, 4, false) && is_access(&log.list[1], 0x1000, 4, true));

    log.count = 0;
    Inst cmp = ins(OP_CMP, MA(32, 0x1000), I(5));
    ok("cmp chi doc", exec_inst(&c, &cmp) == FAULT_NONE && log.count == 1 && is_access(&log.list[0], 0x1000, 4, false));

    log.count = 0;
    c.reg[RBX] = 0x2000;
    Inst mov = ins(OP_MOV, R(RAX, 64), MB(64, RBX, 8));
    ok("mov rax, [rbx+8] doc 8 byte o 0x2008", exec_inst(&c, &mov) == FAULT_NONE && log.count == 1
       && is_access(&log.list[0], 0x2008, 8, false));

    log.count = 0;
    Inst lea = ins(OP_LEA, R(RAX, 64), MB(64, RBX, 8));
    ok("lea khong ghi nhan", exec_inst(&c, &lea) == FAULT_NONE && log.count == 0 && c.reg[RAX] == 0x2008);

    Inst regs = ins(OP_ADD, R(RAX, 64), R(RBX, 64));
    ok("reg-reg khong ghi nhan", exec_inst(&c, &regs) == FAULT_NONE && log.count == 0);

    Inst oob = ins(OP_ADD, MA(64, 0xFFFC), I(1));
    ok("add qword [0xFFFC] fault, khong ghi nhan", exec_inst(&c, &oob) == FAULT_MEM_OOB && log.count == 0);

    // --- 4. capacity ---
    for(int i = 0; i < MEM_LOG_CAP + 3; i++){
        mem_read(&c, (uint64_t)i, 1, &v);
    }
    ok("day log -> dung o MEM_LOG_CAP", log.count == MEM_LOG_CAP && is_access(&log.list[MEM_LOG_CAP - 1], MEM_LOG_CAP - 1, 1, false));

    // --- 5. logging off ---
    mem_set_log(NULL);
    log.count = 0;
    ok("log NULL: doc/ghi van chay, khong crash", mem_write(&c, 0x40, 8, 7) == FAULT_NONE
       && mem_read(&c, 0x40, 8, &v) == FAULT_NONE && v == 7 && log.count == 0);

    printf(fails ? "\n%d test FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}
