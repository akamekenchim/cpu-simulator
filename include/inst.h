#ifndef INST_H
#define INST_H

#include <stdint.h>
#include "cpu.h"
#include "mem.h"

typedef enum { OP_MOV, OP_MOVZX, OP_LEA, OP_ADD, OP_SUB, OP_CMP, OP_IMUL,
               OP_JMP, OP_JCC, OP_HLT } Opcode;
typedef enum { CC_E, CC_NE, CC_B, CC_AE, CC_BE, CC_A,
               CC_L, CC_GE, CC_LE, CC_G } Cond;
typedef enum { OPND_NONE, OPND_REG, OPND_IMM, OPND_MEM } OperandKind;
/**
 * bits: 8/16/32/64 
 * reg: register referenced in the operand
 * imm: immediate, -1 => all 1 
 * mem: for memory access
 */
typedef struct {
    OperandKind kind;
    int     bits;   
    Reg     reg;    
    int64_t imm;    
    MemRef  mem;    
} Operand;

/**
 * basically a line of instruction.
 * mov rax, rcx: opcode - dst_operand - src_operand
 */
typedef struct {
    Opcode  op;
    Cond cond;
    Operand dst, src;
} Inst;

#endif