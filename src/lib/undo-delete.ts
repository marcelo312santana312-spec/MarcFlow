import { toast } from "sonner";

export interface UndoableDeleteOptions {
    /** Mensagem exibida no toast durante os 6 segundos (ex.: "Automação excluída") */
    label: string;
    /** Duração da janela de arrependimento em ms (padrão: 6000ms = 6 segundos) */
    durationMs?: number;
    /** Executa imediatamente na UI para ocultar o item de forma otimista */
    onOptimisticRemove: () => void;
    /** Restaura o item na UI se o usuário clicar em "Desfazer" ou se o DELETE falhar */
    onRestore: () => void;
    /** Executa a exclusão real no servidor após os 6 segundos */
    onCommitDelete: () => Promise<void>;
    /** Mensagem opcional de erro caso o DELETE falhe */
    errorMessage?: string;
}

/**
 * Executa uma exclusão com janela de arrependimento de 6 segundos:
 * - Remove o item imediatamente na interface;
 * - Exibe toast com botão "Desfazer" por 6 segundos;
 * - Se o usuário clicar em "Desfazer", cancela a exclusão no servidor e restaura na hora;
 * - Se passar os 6 segundos sem desfazer, efetiva a exclusão no servidor.
 */
export function scheduleUndoableDelete(opts: UndoableDeleteOptions): void {
    const durationMs = opts.durationMs ?? 6000;
    let undone = false;

    opts.onOptimisticRemove();

    const timer = setTimeout(async () => {
        if (undone) return;
        try {
            await opts.onCommitDelete();
        } catch (err: any) {
            opts.onRestore();
            toast.error(err?.message || opts.errorMessage || "Não foi possível concluir a exclusão.");
        }
    }, durationMs);

    toast(opts.label, {
        description: `Você tem ${Math.round(durationMs / 1000)} segundos para desfazer.`,
        duration: durationMs,
        action: {
            label: "Desfazer",
            onClick: () => {
                if (undone) return;
                undone = true;
                clearTimeout(timer);
                opts.onRestore();
                toast.success("Exclusão desfeita!");
            },
        },
    });
}

/**
 * Exibe um toast de 6 segundos com botão "Desfazer" para itens que já foram
 * movidos para a lixeira (soft-delete) e possuem endpoint de restauração.
 */
export function showUndoRestoreToast(params: {
    label: string;
    durationMs?: number;
    onUndo: () => Promise<void>;
}): void {
    const durationMs = params.durationMs ?? 6000;
    toast(params.label, {
        description: `Você tem ${Math.round(durationMs / 1000)} segundos para desfazer.`,
        duration: durationMs,
        action: {
            label: "Desfazer",
            onClick: () => {
                void params
                    .onUndo()
                    .then(() => toast.success("Item restaurado!"))
                    .catch(() => toast.error("Não foi possível desfazer a exclusão."));
            },
        },
    });
}
