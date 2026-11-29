import type { Import } from "../../Codegen.ts";
export type Imports = ReadonlyArray<Import | {
    readonly kind: "SideEffect";
    readonly module: string;
    readonly attributes: string;
}>;
export declare function parse(source: string): Imports;
//# sourceMappingURL=codeImports.d.ts.map