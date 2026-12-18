declare module "swagger-ui-react" {
 import type { ComponentType } from "react"
 export type SwaggerRequest = { url: string; method?: string; credentials?: RequestCredentials; redirect?: RequestRedirect; headers?: Record<string, string>; [key: string]: unknown }
 type Props = { url: string; plugins?: Array<() => object>; requestInterceptor?: (request: SwaggerRequest) => SwaggerRequest; supportedSubmitMethods?: string[]; persistAuthorization?: boolean; withCredentials?: boolean; queryConfigEnabled?: boolean; docExpansion?: string; defaultModelsExpandDepth?: number; displayRequestDuration?: boolean }
 const SwaggerUI: ComponentType<Props>
 export default SwaggerUI
}
