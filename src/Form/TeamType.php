<?php

namespace App\Form;

use App\Entity\Team;
use App\Entity\Credential;
use App\Repository\CredentialRepository;
use Symfony\Bridge\Doctrine\Form\Type\EntityType;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\CollectionType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Validator\Constraints as Assert;

class TeamType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        /** @var \App\Entity\User|null $user */
        $user = $options['user'] ?? null;

        $builder
            ->add('name', TextType::class, [
                'label' => 'team.form.name',
                'constraints' => [new Assert\NotBlank(message: 'team.form.name_missing'), new Assert\Length(max: 180)],
                'attr' => ['maxlength' => 180],
            ])
            ->add('members', CollectionType::class, [
                'entry_type' => TeamAddMemberType::class,
                'entry_options' => ['csrf_protection' => false],
                'mapped' => false,
                'allow_add' => true,
                'allow_delete' => true,
                'required' => false,
            ]);

        if ($user) {
            $builder->add('credentials', EntityType::class, [
                'class'        => Credential::class,
                'choice_label' => 'name',
                'label'        => 'team.form.passwords',
                'multiple'     => true,
                'expanded'     => true, // cases à cocher
                'required'     => false,
                'by_reference' => false, // 🔥 pour que Symfony appelle addCredential()
                'query_builder' => function (CredentialRepository $repo) use ($user) {
                    // ⚠️ adapte `c.user` si chez toi la propriété s’appelle autrement
                    return $repo->createQueryBuilder('c')
                        ->andWhere('c.user = :user')
                        ->setParameter('user', $user)
                        ->orderBy('c.name', 'ASC');
                },
            ])
            ->add('canRevealPassword', CheckboxType::class, [
                'label' => 'team.access.reveal',
                'mapped' => false,
                'required' => false,
                'data' => false,
                // The page offers two choices, and "0" means that the password stays hidden.
                'false_values' => [null, '0'],
            ]);
        }
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => Team::class,
            'user'       => null,
        ]);
    }
}
