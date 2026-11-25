#include "helpers.h"
#include "exec.h"
#include "alu.h"

int main(void) {
    static Cpu c;

    // --- 1. cond_eval: so với phép so sánh của chính C, mọi cặp giá trị biên ---
    static const uint32_t v[] = { 0, 1, 2, 5, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFB, 0xFFFFFFFF };
    int n = sizeof v / sizeof v[0], bad = 0;
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) {
            uint32_t ua = v[i], ub = v[j];
            int32_t  sa = (int32_t)ua, sb = (int32_t)ub;
            cpu_init(&c);
            alu_cmp(&c, ua, ub, 32);
            bool want[] = { ua == ub, ua != ub, ua < ub, ua >= ub, ua <= ub, ua > ub,
                            sa < sb,  sa >= sb, sa <= sb, sa > sb };
            for (int cc = CC_E; cc <= CC_G; cc++)
                if (cond_eval(&c, (Cond)cc) != want[cc]) {
                    if (bad < 5) printf("     cmp 0x%08X, 0x%08X: cond %d sai\n", ua, ub, cc);
                    bad++;
                }
        }
    ok("cond_eval: 640 ca khop voi C", bad == 0);

    // --- 2. chạy thẳng ---
    Inst p1[] = { ins(OP_MOV, R(RAX,32), I(5)), ins(OP_ADD, R(RAX,32), I(3)), hlt() };
    Program prog1 = PROG(p1);
    cpu_init(&c);
    ok("step 1 lenh: rip = 1",     cpu_step(&c, &prog1) == FAULT_NONE && c.rip == 1 && reg_read(&c,RAX,64) == 5);
    ok("run toi HLT",              cpu_run(&c, &prog1, 100) == FAULT_NONE && c.halted && reg_read(&c,RAX,64) == 8);
    ok("rip sau HLT = 3",          c.rip == 3);
    ok("step khi da halted: no-op", cpu_step(&c, &prog1) == FAULT_NONE && c.rip == 3);

    // --- 3. vòng lặp: tổng 1..10 ---
    Inst p2[] = {
        ins(OP_MOV, R(RAX,32), I(0)),      // 0
        ins(OP_MOV, R(RCX,32), I(1)),      // 1
        ins(OP_ADD, R(RAX,32), R(RCX,32)), // 2  <- loop
        ins(OP_ADD, R(RCX,32), I(1)),      // 3
        ins(OP_CMP, R(RCX,32), I(10)),     // 4
        jcc(CC_LE, 2),                     // 5
        hlt(),                             // 6
    };
    Program prog2 = PROG(p2);
    cpu_init(&c);
    ok("tong 1..10 = 55",          cpu_run(&c, &prog2, 1000) == FAULT_NONE && reg_read(&c,RAX,64) == 55 && c.halted);

    // --- 4. jmp bỏ qua lệnh ---
    Inst p3[] = { ins(OP_MOV, R(RAX,32), I(1)), jmp(3), ins(OP_MOV, R(RAX,32), I(99)), hlt() };
    Program prog3 = PROG(p3);
    cpu_init(&c);
    ok("jmp bo qua lenh 2",        cpu_run(&c, &prog3, 100) == FAULT_NONE && reg_read(&c,RAX,64) == 1);

    // --- 5. fault: rip giữ nguyên ---
    Inst p4[] = { ins(OP_MOV, R(RAX,32), I(7)), ins(OP_MOV, R(RAX,32), MA(32, MEM_SIZE - 2)), hlt() };
    Program prog4 = PROG(p4);
    cpu_init(&c);
    ok("fault giua chuong trinh",  cpu_run(&c, &prog4, 100) == FAULT_MEM_OOB);
    ok("rip tro vao lenh loi (1)", c.rip == 1 && !c.halted && reg_read(&c,RAX,64) == 7);

    // --- 6. vòng vô hạn ---
    Inst p5[] = { jmp(0) };
    Program prog5 = PROG(p5);
    cpu_init(&c);
    ok("jmp 0 -> STEP_LIMIT",      cpu_run(&c, &prog5, 1000) == FAULT_STEP_LIMIT);

    // --- 7. chạy quá cuối chương trình ---
    Inst p6[] = { ins(OP_MOV, R(RAX,32), I(1)) };
    Program prog6 = PROG(p6);
    cpu_init(&c);
    ok("lenh cuoi chay duoc",      cpu_step(&c, &prog6) == FAULT_NONE && c.rip == 1);
    ok("fetch ngoai -> BAD_RIP",   cpu_step(&c, &prog6) == FAULT_BAD_RIP && c.rip == 1);

    // --- 8. nhảy ra ngoài: lỗi ở lần FETCH sau, không phải ở jmp ---
    Inst p7[] = { jmp(50) };
    Program prog7 = PROG(p7);
    cpu_init(&c);
    ok("jmp 50 tu no khong loi",   cpu_step(&c, &prog7) == FAULT_NONE && c.rip == 50);
    ok("fetch tai 50 -> BAD_RIP",  cpu_step(&c, &prog7) == FAULT_BAD_RIP);

    printf(fails ? "\n%d test FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}