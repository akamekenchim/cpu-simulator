#ifndef DISASM_H
#define DISASM_H
#include "cpu.h"
#include "inst.h"
#include <stddef.h>


const char *reg_name(Reg r, int bits);
int fmt_inst(const Inst *in, char *buf, size_t n);



#endif