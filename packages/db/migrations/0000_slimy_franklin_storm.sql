CREATE TABLE "accounts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"wallet_address" char(42) NOT NULL,
	"role" varchar(16) NOT NULL,
	"wallet_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "holdings" (
	"account_id" bigint NOT NULL,
	"issuer_id" bigint NOT NULL,
	"holder_address" char(42) NOT NULL,
	"balance" bigint DEFAULT 0 NOT NULL,
	"last_synced_block" bigint
);
--> statement-breakpoint
CREATE TABLE "issuers" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" varchar(64) NOT NULL,
	"account_id" bigint NOT NULL,
	"contract_address" char(42),
	"issuer_wallet" char(42) NOT NULL,
	"business_name" varchar(128) NOT NULL,
	"category" varchar(48),
	"province" varchar(64),
	"city" varchar(64),
	"description" text,
	"legal_docs" jsonb,
	"profit_sharing_ratio" integer NOT NULL,
	"price_per_unit" bigint,
	"max_supply" bigint,
	"is_active" boolean DEFAULT false NOT NULL,
	"deployed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "periods" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"code" varchar(12) NOT NULL,
	"year" smallint NOT NULL,
	"month" smallint NOT NULL,
	"week" smallint NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qris_transactions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" bigint NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"amount" bigint NOT NULL,
	"external_ref" varchar(128) NOT NULL,
	"txn_date" date GENERATED ALWAYS AS ((occurred_at AT TIME ZONE 'UTC')::date) STORED NOT NULL
);
--> statement-breakpoint
CREATE TABLE "investor_profiles" (
	"account_id" bigint PRIMARY KEY NOT NULL,
	"display_name" varchar(128),
	"kyc_status" varchar(16) DEFAULT 'unverified' NOT NULL,
	"kyc_payload" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"account_id" bigint NOT NULL,
	"issuer_id" bigint NOT NULL,
	"payment_source" varchar(128) NOT NULL,
	"paid_amount" bigint NOT NULL,
	"price_per_unit" bigint NOT NULL,
	"units" bigint NOT NULL,
	"change_amount" bigint NOT NULL,
	"price_version" varchar(16) NOT NULL,
	"holder_address" char(42) NOT NULL,
	"status" varchar(16) NOT NULL,
	"tx_id" bigint,
	"error" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"account_id" bigint NOT NULL,
	"token_hash" char(64) NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "siwe_nonces" (
	"nonce" varchar(64) PRIMARY KEY NOT NULL,
	"address" char(42) NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "attestations" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" bigint NOT NULL,
	"period_id" bigint NOT NULL,
	"kind" varchar(16) NOT NULL,
	"attestation_uid" char(66) NOT NULL,
	"artifact_id" bigint,
	"tx_id" bigint,
	"attested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calculation_artifacts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" varchar(16) NOT NULL,
	"issuer_id" bigint NOT NULL,
	"period_id" bigint NOT NULL,
	"ref_hash" char(66) NOT NULL,
	"payload" jsonb NOT NULL,
	"versions" jsonb NOT NULL,
	"snapshot_block" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "financial_reports" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" bigint NOT NULL,
	"period_id" bigint NOT NULL,
	"total_revenue" bigint NOT NULL,
	"cash_revenue" bigint NOT NULL,
	"digital_revenue" bigint NOT NULL,
	"notes" text,
	"status" varchar(16) NOT NULL,
	"qris_revenue" bigint,
	"deviation" bigint,
	"consistency_score" smallint,
	"flagged" boolean DEFAULT false NOT NULL,
	"artifact_id" bigint,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "issuer_scores" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" bigint NOT NULL,
	"period_id" bigint NOT NULL,
	"score" integer NOT NULL,
	"avg_revenue" bigint NOT NULL,
	"volatility_index" smallint NOT NULL,
	"consistency_score" smallint NOT NULL,
	"deviation" bigint NOT NULL,
	"scoring_method_version" varchar(16) NOT NULL,
	"attestation_id" bigint
);
--> statement-breakpoint
CREATE TABLE "report_attachments" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" bigint NOT NULL,
	"report_id" bigint,
	"filename" varchar(256) NOT NULL,
	"content_type" varchar(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" char(64) NOT NULL,
	"storage_key" varchar(256) NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "distribution_batches" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"distribution_id" bigint NOT NULL,
	"batch_index" integer NOT NULL,
	"batch_total" bigint NOT NULL,
	"tx_id" bigint,
	"status" varchar(16) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "distribution_payouts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"batch_id" bigint NOT NULL,
	"account_id" bigint,
	"holder_address" char(42) NOT NULL,
	"amount" bigint NOT NULL,
	"is_remainder_applied" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "distributions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"issuer_id" bigint NOT NULL,
	"period_id" bigint NOT NULL,
	"total_amount" bigint NOT NULL,
	"calculation_ref_hash" char(66) NOT NULL,
	"artifact_id" bigint,
	"status" varchar(16) NOT NULL,
	"snapshot_block" bigint,
	"distributed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "indexed_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"contract_address" char(42) NOT NULL,
	"event_name" varchar(48) NOT NULL,
	"block_number" bigint NOT NULL,
	"log_index" integer NOT NULL,
	"tx_hash" char(66) NOT NULL,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "indexer_cursors" (
	"stream" varchar(64) PRIMARY KEY NOT NULL,
	"last_block" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "onchain_transactions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"method" varchar(48) NOT NULL,
	"args" jsonb NOT NULL,
	"contract_address" char(42),
	"tx_hash" char(66),
	"nonce" bigint,
	"status" varchar(16) NOT NULL,
	"block_number" bigint,
	"gas_used" bigint,
	"error" text,
	"idempotency_key" varchar(160),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agent_decisions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"run_id" bigint NOT NULL,
	"decision" varchar(16) NOT NULL,
	"reasoning" text,
	"concerns" jsonb,
	"reviewed_by" bigint,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"graph_name" varchar(48) NOT NULL,
	"issuer_id" bigint,
	"period_id" bigint,
	"status" varchar(16) NOT NULL,
	"model" varchar(48) NOT NULL,
	"prompt_version" varchar(48) NOT NULL,
	"helper_versions" jsonb,
	"dry_run" boolean DEFAULT false NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agent_tool_calls" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"run_id" bigint NOT NULL,
	"seq" integer NOT NULL,
	"tool_name" varchar(48) NOT NULL,
	"args" jsonb,
	"result" jsonb,
	"gate_verdict" jsonb,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_webhook_events" (
	"event_id" varchar(128) PRIMARY KEY NOT NULL,
	"provider" varchar(32) NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holdings" ADD CONSTRAINT "holdings_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuers" ADD CONSTRAINT "issuers_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qris_transactions" ADD CONSTRAINT "qris_transactions_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investor_profiles" ADD CONSTRAINT "investor_profiles_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_tx_id_onchain_transactions_id_fk" FOREIGN KEY ("tx_id") REFERENCES "public"."onchain_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestations" ADD CONSTRAINT "attestations_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestations" ADD CONSTRAINT "attestations_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestations" ADD CONSTRAINT "attestations_artifact_id_calculation_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."calculation_artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestations" ADD CONSTRAINT "attestations_tx_id_onchain_transactions_id_fk" FOREIGN KEY ("tx_id") REFERENCES "public"."onchain_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calculation_artifacts" ADD CONSTRAINT "calculation_artifacts_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calculation_artifacts" ADD CONSTRAINT "calculation_artifacts_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_reports" ADD CONSTRAINT "financial_reports_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_reports" ADD CONSTRAINT "financial_reports_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_reports" ADD CONSTRAINT "financial_reports_artifact_id_calculation_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."calculation_artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer_scores" ADD CONSTRAINT "issuer_scores_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer_scores" ADD CONSTRAINT "issuer_scores_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer_scores" ADD CONSTRAINT "issuer_scores_attestation_id_attestations_id_fk" FOREIGN KEY ("attestation_id") REFERENCES "public"."attestations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_attachments" ADD CONSTRAINT "report_attachments_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_attachments" ADD CONSTRAINT "report_attachments_report_id_financial_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."financial_reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_batches" ADD CONSTRAINT "distribution_batches_distribution_id_distributions_id_fk" FOREIGN KEY ("distribution_id") REFERENCES "public"."distributions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_batches" ADD CONSTRAINT "distribution_batches_tx_id_onchain_transactions_id_fk" FOREIGN KEY ("tx_id") REFERENCES "public"."onchain_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_payouts" ADD CONSTRAINT "distribution_payouts_batch_id_distribution_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."distribution_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_payouts" ADD CONSTRAINT "distribution_payouts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distributions" ADD CONSTRAINT "distributions_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distributions" ADD CONSTRAINT "distributions_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distributions" ADD CONSTRAINT "distributions_artifact_id_calculation_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."calculation_artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_decisions" ADD CONSTRAINT "agent_decisions_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_decisions" ADD CONSTRAINT "agent_decisions_reviewed_by_accounts_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_tool_calls" ADD CONSTRAINT "agent_tool_calls_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_accounts_wallet" ON "accounts" USING btree ("wallet_address");--> statement-breakpoint
CREATE INDEX "idx_accounts_role" ON "accounts" USING btree ("role") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_holdings_pk" ON "holdings" USING btree ("account_id","issuer_id");--> statement-breakpoint
CREATE INDEX "idx_holdings_issuer" ON "holdings" USING btree ("issuer_id") WHERE balance > 0;--> statement-breakpoint
CREATE INDEX "idx_holdings_address" ON "holdings" USING btree ("holder_address");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_issuers_issuer_id" ON "issuers" USING btree ("issuer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_issuers_contract" ON "issuers" USING btree ("contract_address") WHERE contract_address IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_issuers_active" ON "issuers" USING btree ("is_active","category") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_periods_code" ON "periods" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_periods_year_month" ON "periods" USING btree ("year","month");--> statement-breakpoint
CREATE INDEX "idx_periods_start_date" ON "periods" USING btree ("start_date");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_qris_external_ref" ON "qris_transactions" USING btree ("external_ref");--> statement-breakpoint
CREATE INDEX "idx_qris_issuer_time" ON "qris_transactions" USING btree ("issuer_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_qris_issuer_date" ON "qris_transactions" USING btree ("issuer_id","txn_date");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_purchases_payment_source" ON "purchases" USING btree ("payment_source");--> statement-breakpoint
CREATE INDEX "idx_purchases_account" ON "purchases" USING btree ("account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_purchases_issuer" ON "purchases" USING btree ("issuer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_purchases_open" ON "purchases" USING btree ("status","created_at") WHERE status IN ('pending','paid','minting');--> statement-breakpoint
CREATE UNIQUE INDEX "idx_sessions_token_hash" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "idx_sessions_account" ON "sessions" USING btree ("account_id","expires_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_sessions_active" ON "sessions" USING btree ("expires_at") WHERE revoked_at IS NULL;--> statement-breakpoint
CREATE INDEX "idx_siwe_nonces_address" ON "siwe_nonces" USING btree ("address") WHERE used_at IS NULL;--> statement-breakpoint
CREATE INDEX "idx_siwe_nonces_expiry" ON "siwe_nonces" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_attestations_uid" ON "attestations" USING btree ("attestation_uid");--> statement-breakpoint
CREATE INDEX "idx_attestations_lookup" ON "attestations" USING btree ("issuer_id","period_id","kind","attested_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "idx_artifacts_ref_hash" ON "calculation_artifacts" USING btree ("ref_hash");--> statement-breakpoint
CREATE INDEX "idx_artifacts_issuer_period" ON "calculation_artifacts" USING btree ("issuer_id","period_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_reports_issuer_period_active" ON "financial_reports" USING btree ("issuer_id","period_id") WHERE status <> 'rejected';--> statement-breakpoint
CREATE INDEX "idx_reports_status_flagged" ON "financial_reports" USING btree ("status","flagged") WHERE status IN ('submitted','under_review');--> statement-breakpoint
CREATE INDEX "idx_reports_issuer_period" ON "financial_reports" USING btree ("issuer_id","period_id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "idx_scores_issuer_period" ON "issuer_scores" USING btree ("issuer_id","period_id");--> statement-breakpoint
CREATE INDEX "idx_scores_period" ON "issuer_scores" USING btree ("period_id");--> statement-breakpoint
CREATE INDEX "idx_attachments_report" ON "report_attachments" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "idx_attachments_sha" ON "report_attachments" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "idx_attachments_unattached" ON "report_attachments" USING btree ("issuer_id","uploaded_at") WHERE report_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_batches_dist_index" ON "distribution_batches" USING btree ("distribution_id","batch_index");--> statement-breakpoint
CREATE INDEX "idx_payouts_account" ON "distribution_payouts" USING btree ("account_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_payouts_address" ON "distribution_payouts" USING btree ("holder_address");--> statement-breakpoint
CREATE INDEX "idx_payouts_batch" ON "distribution_payouts" USING btree ("batch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_distributions_issuer_period" ON "distributions" USING btree ("issuer_id","period_id");--> statement-breakpoint
CREATE INDEX "idx_distributions_status" ON "distributions" USING btree ("status") WHERE status <> 'completed';--> statement-breakpoint
CREATE UNIQUE INDEX "idx_events_unique" ON "indexed_events" USING btree ("tx_hash","log_index");--> statement-breakpoint
CREATE INDEX "idx_events_contract_block" ON "indexed_events" USING btree ("contract_address","block_number" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_events_unprocessed" ON "indexed_events" USING btree ("event_name","block_number") WHERE processed_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_onchain_tx_hash" ON "onchain_transactions" USING btree ("tx_hash") WHERE tx_hash IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_onchain_pending" ON "onchain_transactions" USING btree ("status","submitted_at") WHERE status IN ('queued','submitted');--> statement-breakpoint
CREATE INDEX "idx_onchain_method" ON "onchain_transactions" USING btree ("method","submitted_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_agent_runs_issuer" ON "agent_runs" USING btree ("issuer_id","period_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_agent_runs_status" ON "agent_runs" USING btree ("status","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_tool_calls_run" ON "agent_tool_calls" USING btree ("run_id","seq");--> statement-breakpoint
CREATE INDEX "idx_tool_calls_tool" ON "agent_tool_calls" USING btree ("tool_name","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_payment_webhook_received" ON "payment_webhook_events" USING btree ("provider","received_at" DESC NULLS LAST);