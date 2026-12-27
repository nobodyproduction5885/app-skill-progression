import type { Actions, Workspace, DialogState } from './models.js';
interface Props {
    state: DialogState;
    workspace: Workspace;
    actions: Actions;
    onClose: () => void;
}
export declare function ActionDialog({ state, workspace: w, actions: a, onClose }: Props): JSX.Element;
export {};
