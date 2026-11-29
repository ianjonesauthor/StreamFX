import type { Fragment } from "../../Codegen.ts";
/** Parse schema expressions and types, keeping their spelling except for tracked references. */
export declare function parse(source: string, references: ReadonlyMap<string, Fragment>, kind: "runtime" | "Type"): Fragment;
//# sourceMappingURL=codeExpression.d.ts.map