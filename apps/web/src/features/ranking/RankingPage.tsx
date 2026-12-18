import { ContentSheet } from '../../components/ContentSheet';
import { PageHeader } from '../../components/PageHeader';
import { RankingContent } from './RankingContent';

export function RankingPage() {
  return (
    <>
      <PageHeader back={{ to: '/food', label: '吃什么' }} title="口碑榜" subtitle="贝叶斯加权防刷榜，真实口碑一目了然" />
      <ContentSheet>
        <RankingContent />
      </ContentSheet>
    </>
  );
}
