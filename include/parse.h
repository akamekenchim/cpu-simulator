#ifndef PARSE_H
#define PARSE_H

#include <stdint.h>
#include "inst.h"

/**
 * Assembler for the GNU as `.intel_syntax noprefix` subset this simulator runs.
 * text -> Inst[] in two passes:
 *   pass 1: split lines, drop `#` comments, collect labels, skip directives
 *   pass 2: parse operands, resolve label names -> instruction index
 * Fixed-size arrays only (no malloc), same as Cpu.mem.
 */

#define ASM_MAX_INST    256     // instructions per program
#define ASM_MAX_LABELS  64
#define ASM_MAX_ERRORS  32      // errors past this are dropped
#define ASM_NAME_LEN    32      // label name incl. '\0'
#define ASM_MSG_LEN     256     // error message incl. '\0' (UTF-8, Vietnamese)
#define ASM_LINE_LEN    256     // one source line incl. '\0'

/**
 * line: 1-based source line the error points at
 * msg:  message shown to the student (UTF-8)
 */
typedef struct {
    int  line;
    char msg[ASM_MSG_LEN];
} AsmError;

/**
 * name:   lowercase label name, without ':'
 * target: index of the instruction right after the label
 */
typedef struct {
    char     name[ASM_NAME_LEN];
    uint64_t target;
} AsmLabel;

/**
 * code / src_line: instruction i and the 1-based source line it came from
 * count:           number of instructions in code[]
 * labels:          every label, in definition order
 * errors:          sorted by line (stable); error_count == 0 means the program is valid
 */
typedef struct {
    Inst     code[ASM_MAX_INST];
    int      src_line[ASM_MAX_INST];
    uint64_t count;
    AsmLabel labels[ASM_MAX_LABELS];
    int      label_count;
    AsmError errors[ASM_MAX_ERRORS];
    int      error_count;
} AsmProgram;

// Parses a whole source text (lines split by "\n" or "\r\n"). Returns error_count.
// *out is always fully overwritten; on error code[]/count must not be used.
int asm_parse(const char *src, AsmProgram *out);

#endif
