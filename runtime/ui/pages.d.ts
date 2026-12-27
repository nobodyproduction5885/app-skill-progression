import type { Actions, Workspace, Page } from './models.js';
interface Props {
    workspace: Workspace;
    actions: Actions;
}
export declare function Overview({ workspace: w, actions: a }: Props): JSX.Element;
export declare function Skills({ workspace: w, actions: a }: Props): JSX.Element;
export declare function Achievements({ workspace: w, actions: a }: Props): JSX.Element;
export declare function Activities({ workspace: w, actions: a }: Props): JSX.Element;
export declare function CatalogPage({ workspace: w, actions: a }: Props): JSX.Element;
export declare function Exchange({ workspace: w, actions: a }: Props): JSX.Element;
export declare function Profiles({ workspace: w, actions: a }: Props): JSX.Element;
export declare function Connections(): JSX.Element;
export declare function PageContent({ page, ...props }: Props & {
    page: Page;
}): JSX.Element;
export {};
